// Registration extras against a real database (docs/07 § 114): leader
// approval, QR tickets, age / grade limits and the new question types —
// and who may do each.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; text: string }[] = [];
vi.mock("@/lib/email/send", () => ({
	emailEnabled: () => true,
	sendEmail: async (m: { to: string; subject: string; text: string }) => {
		sent.push(m);
		return true;
	},
}));
vi.mock("@/lib/site-origin", () => ({
	siteOrigin: async () => "https://leaders.heartcity.test",
}));
vi.mock("next/server", async (orig) => ({
	...(await orig<typeof import("next/server")>()),
	after: (fn: () => unknown) => {
		void fn();
	},
}));

import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createEvent } from "@/modules/calendar/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addQuestion,
	_addRegistrants,
	_addSelectionType,
	_approveSubmission,
	_createRegistration,
	_declineSubmission,
	_setRequiresApproval,
	_signUp,
	_updateRegistration,
} from "../actions";
import { listWaitingApproval } from "../approval-queries";
import { _checkIn, _saveAutomations } from "../extras-actions";
import { getSignupPage } from "../queries";
import { _checkInTicket, getTicket } from "../tickets";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const mike: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-mike",
	email: "mike@example.com",
};
const leaderView: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { registrations: "view" },
};
const leaderEdit: AppUser = {
	...leaderView,
	grants: { registrations: "edit" },
};

let regId: string;

beforeEach(async () => {
	await resetTestDb();
	sent.length = 0;
	await db.person.update({
		where: { id: "seed-person-mike" },
		data: {
			email: "mike@example.com",
			birthdate: new Date("1985-03-01T12:00:00Z"),
		},
	});
	const e = await _createEvent(admin, {
		name: "Youth Trip",
		calendarId: "seed-calendar-church",
		allDay: false,
		startDate: "2027-06-14",
		startTime: "09:00",
		endTime: "17:00",
	});
	regId = (await _createRegistration(admin, { eventId: e.id })).id;
	await db.registration.update({
		where: { id: regId },
		data: { publishedAt: new Date() },
	});
	await _updateRegistration(admin, {
		id: regId,
		capacity: 1,
		waitlistEnabled: true,
		mode: "person",
		cost: "",
	});
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("leader approval", () => {
	it("only managers turn it on; edit-level leaders approve", async () => {
		await expect(
			_setRequiresApproval(leaderEdit, { id: regId, on: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _setRequiresApproval(admin, { id: regId, on: true });
		const res = await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
		});
		expect(res.awaiting).toBe(true);
		expect(sent.at(-1)?.subject).toBe("Registration received: Youth Trip");
		const waiting = await listWaitingApproval(leaderView, regId);
		expect(waiting).toHaveLength(1);
		for (const who of [leaderView, mike]) {
			await expect(
				_approveSubmission(who, { id: waiting[0]?.id }),
			).rejects.toBeInstanceOf(ForbiddenError);
		}
		// Waiting people can't be checked in yet.
		const row = await db.registrant.findFirstOrThrow({
			where: { registrationId: regId },
		});
		await expect(
			_checkIn(admin, { id: row.id, checkedIn: true }),
		).rejects.toBeInstanceOf(ConflictError);

		await _approveSubmission(leaderEdit, { id: waiting[0]?.id });
		expect(await listWaitingApproval(admin, regId)).toHaveLength(0);
		expect(sent.at(-1)?.subject).toBe("You're approved: Youth Trip");
		expect(sent.at(-1)?.text).toMatch(/ticket code/i);
		await expect(
			_approveSubmission(leaderEdit, { id: waiting[0]?.id }),
		).rejects.toBeInstanceOf(ConflictError);
		await _checkIn(admin, { id: row.id, checkedIn: true });
	});

	it("the confirm tag waits for approval", async () => {
		const tag = await db.tag.create({
			data: { name: "Trip 2027" },
		});
		await _saveAutomations(admin, { id: regId, confirmTagId: tag.id });
		await _setRequiresApproval(admin, { id: regId, on: true });
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
		});
		const tagged = () =>
			db.personTag.count({
				where: { personId: "seed-person-mike", tagId: tag.id },
			});
		expect(await tagged()).toBe(0);
		const [w] = await listWaitingApproval(admin, regId);
		await _approveSubmission(admin, { id: w?.id });
		expect(await tagged()).toBe(1);
	});

	it("declining cancels and moves the waitlist up", async () => {
		await _setRequiresApproval(admin, { id: regId, on: true });
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
		});
		// Someone else lands on the waitlist (capacity 1), added by a leader.
		await _addRegistrants(admin, {
			registrationId: regId,
			personIds: ["seed-person-planner"],
		});
		const [w] = await listWaitingApproval(admin, regId);
		await _declineSubmission(admin, {
			id: w?.id,
			note: "Trip is for students.",
		});
		const rows = await db.registrant.findMany({
			where: { registrationId: regId },
			select: { personId: true, status: true },
		});
		expect(Object.fromEntries(rows.map((r) => [r.personId, r.status]))).toEqual(
			{ "seed-person-mike": "cancelled", "seed-person-planner": "confirmed" },
		);
		const declined = sent.find((m) => m.subject.startsWith("About your"));
		expect(declined?.text).toContain("Trip is for students.");
	});

	it("leaders adding people skip approval", async () => {
		await _setRequiresApproval(admin, { id: regId, on: true });
		await _addRegistrants(admin, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
		});
		expect(await listWaitingApproval(admin, regId)).toHaveLength(0);
	});
});

describe("QR tickets", () => {
	it("each registration gets a code; the family sees it, leaders check in with it", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
		});
		const page = await getSignupPage(mike, regId);
		expect(page?.tickets).toHaveLength(1);
		const code = page?.tickets[0]?.code ?? "";
		expect(code).toMatch(/^[A-Z2-9]{8}$/);

		const mine = await getTicket(mike, code.toLowerCase());
		expect(mine?.canCheckIn).toBe(false);
		expect(await getTicket(leaderView, code)).toBeNull();
		const desk = await getTicket(
			leaderEdit,
			`${code.slice(0, 4)}-${code.slice(4)}`,
		);
		expect(desk?.canCheckIn).toBe(true);

		await expect(_checkInTicket(mike, { code })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		expect((await _checkInTicket(leaderEdit, { code })).count).toBe(1);
		expect((await _checkInTicket(leaderEdit, { code })).count).toBe(0);
		const row = await db.registrant.findFirstOrThrow({
			where: { registrationId: regId },
		});
		expect(row.checkedInAt).not.toBeNull();
	});

	it("older registrations get a code when the page opens", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
		});
		await db.registrationSubmission.updateMany({
			where: { registrationId: regId },
			data: { ticketCode: null },
		});
		const page = await getSignupPage(mike, regId);
		expect(page?.tickets[0]?.code).toMatch(/^[A-Z2-9]{8}$/);
	});
});

describe("age / grade limits", () => {
	it("blocks people outside the ages; leaders can still add them", async () => {
		await expect(
			_addSelectionType(admin, {
				registrationId: regId,
				name: "Bad",
				minAge: "18",
				maxAge: "12",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		const t = await _addSelectionType(admin, {
			registrationId: regId,
			name: "Student",
			minGrade: "6",
			maxGrade: "12",
		});
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				selections: { "seed-person-mike": t.id },
			}),
		).rejects.toThrow(/Student is for/);
		await _addRegistrants(admin, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			selections: { "seed-person-mike": t.id },
		});
		const row = await db.registrant.findFirstOrThrow({
			where: { registrationId: regId },
		});
		expect(row.selectionTypeId).toBe(t.id);
	});
});

describe("new question types", () => {
	it("checks and saves picks, numbers and emails", async () => {
		const q = await _addQuestion(admin, {
			registrationId: regId,
			label: "Meals",
			kind: "checkboxes",
			options: "Breakfast\nLunch\nDinner",
			required: true,
		});
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: { "seed-person-mike": { [q.id]: "Brunch" } },
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			answers: { "seed-person-mike": { [q.id]: "Lunch\nBreakfast" } },
		});
		const a = await db.registrationAnswer.findFirstOrThrow({
			where: { questionId: q.id },
		});
		expect(a.value).toBe("Lunch\nBreakfast");
	});
});
