// Selection types, registration numbers and once-per-registration questions
// against a real database (docs/07 § 56).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createEvent } from "@/modules/calendar/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addQuestion,
	_addRegistrants,
	_addSelectionType,
	_cancelRegistrant,
	_changeRegistrantSelection,
	_createRegistration,
	_removeSelectionType,
	_setConfirmationMessage,
	_signUp,
	_updateRegistration,
	_updateSelectionType,
} from "../actions";
import { getRoster, getSignupPage, getSubmission } from "../queries";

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
/** Mike heads the Thompson household (Sarah spouse, Ellie child). */
const mike: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-mike",
};
const pat: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "member",
	personId: "seed-person-pat",
};
const leaderEdit: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { registrations: "edit" },
};

let regId: string;
let student: string;
let leader: string;

async function statusOf(personId: string) {
	const r = await db.registrant.findUnique({
		where: { registrationId_personId: { registrationId: regId, personId } },
		select: { status: true, selectionTypeId: true, priceCents: true },
	});
	return r;
}

beforeEach(async () => {
	await resetTestDb();
	const e = await _createEvent(admin, {
		name: "Youth Camp",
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
		waitlistEnabled: true,
		mode: "person",
		cost: "",
	});
	student = (
		await _addSelectionType(admin, {
			registrationId: regId,
			name: "Student",
			price: "$150",
			capacity: 1,
		})
	).id;
	leader = (
		await _addSelectionType(admin, {
			registrationId: regId,
			name: "Leader",
			price: "",
			leadersOnly: true,
		})
	).id;
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("selection types", () => {
	it("only registration.manage sets them up", async () => {
		await expect(
			_addSelectionType(leaderEdit, { registrationId: regId, name: "X" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_addSelectionType(mike, { registrationId: regId, name: "X" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("members must pick one, and can't pick a leaders-only one", async () => {
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				selections: { "seed-person-mike": leader },
			}),
		).rejects.toBeInstanceOf(ValidationError);
		const page = await getSignupPage(mike, regId);
		expect(page?.selections.map((s) => s.name)).toEqual(["Student"]);
	});

	it("prices are kept per person and each type has its own spots + waitlist", async () => {
		const res = await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
			selections: {
				"seed-person-mike": student,
				"seed-person-sarah": student,
			},
		});
		// One Student spot: Mike gets it, Sarah waits (and is not charged until she gets in).
		expect(res).toMatchObject({
			confirmed: ["Mike Thompson"],
			waitlisted: ["Sarah Thompson"],
			totalCents: 15000,
			pendingCents: 15000,
		});
		expect(res.number).toBeGreaterThanOrEqual(1001);
		expect(await statusOf("seed-person-mike")).toMatchObject({
			status: "confirmed",
			selectionTypeId: student,
			priceCents: 15000,
		});

		// A leader puts Pat in the leaders-only type: it has no limit.
		await _addRegistrants(leaderEdit, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			selections: { "seed-person-pat": leader },
		});
		expect(await statusOf("seed-person-pat")).toMatchObject({
			status: "confirmed",
			selectionTypeId: leader,
			priceCents: null, // free
		});

		// The price changing later doesn't change what Mike owes.
		await _updateSelectionType(admin, {
			id: student,
			name: "Student",
			price: "$175",
			capacity: 1,
		});
		expect((await statusOf("seed-person-mike"))?.priceCents).toBe(15000);

		// Mike cancels → Sarah moves up into his Student spot.
		const row = await db.registrant.findFirstOrThrow({
			where: { registrationId: regId, personId: "seed-person-mike" },
		});
		await _cancelRegistrant(mike, { id: row.id });
		expect((await statusOf("seed-person-sarah"))?.status).toBe("confirmed");
	});

	it("raising a type's limit lets its waitlist in", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
			selections: {
				"seed-person-mike": student,
				"seed-person-sarah": student,
			},
		});
		await _updateSelectionType(admin, {
			id: student,
			name: "Student",
			price: "$150",
			capacity: 2,
		});
		expect((await statusOf("seed-person-sarah"))?.status).toBe("confirmed");
	});

	it("a full type with no waitlist refuses and says which", async () => {
		await _updateRegistration(admin, {
			id: regId,
			waitlistEnabled: false,
			mode: "person",
			cost: "",
		});
		await _signUp(pat, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			selections: { "seed-person-pat": student },
		});
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				selections: { "seed-person-mike": student },
			}),
		).rejects.toThrow(/Student is full/);
	});

	it("leaders with edit change someone's type (re-priced); members can't", async () => {
		await _addRegistrants(leaderEdit, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			selections: { "seed-person-pat": student },
		});
		const row = await db.registrant.findFirstOrThrow({
			where: { registrationId: regId, personId: "seed-person-pat" },
		});
		await expect(
			_changeRegistrantSelection(mike, { id: row.id, selectionTypeId: leader }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _changeRegistrantSelection(leaderEdit, {
			id: row.id,
			selectionTypeId: leader,
		});
		expect(await statusOf("seed-person-pat")).toMatchObject({
			selectionTypeId: leader,
			priceCents: null, // free
		});
	});

	it("removed types disappear from the sign-up page", async () => {
		await _removeSelectionType(admin, { id: student });
		const page = await getSignupPage(mike, regId);
		expect(page?.selections.map((s) => s.name)).toEqual([]);
	});
});

describe("registrations (submissions)", () => {
	it("registration questions are asked once and kept on the submission", async () => {
		const q = await _addQuestion(admin, {
			registrationId: regId,
			label: "Emergency contact",
			kind: "text",
			options: "",
			required: true,
			scope: "registration",
		});
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				selections: { "seed-person-mike": student },
			}),
		).rejects.toBeInstanceOf(ValidationError);
		const res = await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
			selections: {
				"seed-person-mike": student,
				"seed-person-sarah": student,
			},
			submissionAnswers: { [q.id]: "Grandma 555-0100" },
		});
		const sub = await db.registrationSubmission.findFirstOrThrow({
			where: { registrationId: regId },
			include: { answers: true, registrants: true },
		});
		expect(sub.number).toBe(res.number);
		expect(sub.contactPersonId).toBe("seed-person-mike");
		expect(sub.registrants).toHaveLength(2);
		expect(sub.answers.map((a) => a.value)).toEqual(["Grandma 555-0100"]);

		// Leaders see it; the roster's questions are attendee questions only.
		const detail = await getSubmission(leaderEdit, regId, sub.id);
		expect(detail?.s.number).toBe(sub.number);
		const roster = await getRoster(leaderEdit, regId);
		expect(roster?.questions.map((x) => x.label)).toEqual([]);
		expect(roster?.rows.map((r) => r.submissionNumber)).toEqual([
			sub.number,
			sub.number,
		]);
	});

	it("members can't open a registration's detail", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			selections: { "seed-person-mike": student },
		});
		const sub = await db.registrationSubmission.findFirstOrThrow({
			where: { registrationId: regId },
		});
		await expect(getSubmission(mike, regId, sub.id)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("only registration.manage sets the confirmation message", async () => {
		await expect(
			_setConfirmationMessage(leaderEdit, { id: regId, message: "Hi" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _setConfirmationMessage(admin, { id: regId, message: "See you!" });
		const page = await getSignupPage(mike, regId);
		expect(page?.confirmationMessage).toBe("See you!");
	});
});
