// Registrations part 3 against a real database (docs/07 § 58): assignments,
// forms, reminders, the tag automation, staff alerts, check-in, email
// everyone and the download — and who may do each.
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
	_cancelRegistrant,
	_createRegistration,
	_guestSignUp,
	_signUp,
	_updateRegistration,
} from "../actions";
import { runRegistrationReminders } from "../automations";
import {
	_addAgreement,
	_addAssignmentOption,
	_addAssignmentType,
	_addReminder,
	_assign,
	_checkIn,
	_emailEveryone,
	_exportRoster,
	_saveAutomations,
	_updateAgreement,
} from "../extras-actions";
import {
	getAssignmentsBoard,
	getCheckIn,
	getSubmissionForms,
} from "../extras-queries";
import { getSignupPage } from "../queries";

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
let eventStart: Date;

async function registrantOf(personId: string) {
	return db.registrant.findFirstOrThrow({
		where: { registrationId: regId, personId },
	});
}

beforeEach(async () => {
	await resetTestDb();
	sent.length = 0;
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2018-06-01T12:00:00Z") },
	});
	await db.person.update({
		where: { id: "seed-person-mike" },
		data: { email: "mike@example.com" },
	});
	const e = await _createEvent(admin, {
		name: "Family Camp",
		calendarId: "seed-calendar-church",
		allDay: false,
		startDate: "2027-06-14",
		startTime: "09:00",
		endTime: "17:00",
	});
	eventStart = (await db.event.findUniqueOrThrow({ where: { id: e.id } }))
		.startsAt;
	regId = (await _createRegistration(admin, { eventId: e.id })).id;
	await db.registration.update({
		where: { id: regId },
		data: { publishedAt: new Date() },
	});
	await _updateRegistration(admin, {
		id: regId,
		capacity: 3,
		waitlistEnabled: true,
		mode: "family",
		cost: "",
	});
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("who may do what", () => {
	it("set-up needs manage; placing, check-in, email and download need edit", async () => {
		await expect(
			_addAssignmentType(leaderEdit, { registrationId: regId, name: "Cabin" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_addAgreement(leaderEdit, {
				registrationId: regId,
				title: "Waiver",
				body: "x",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_addReminder(leaderEdit, { registrationId: regId, daysBefore: 2 }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_saveAutomations(leaderEdit, { id: regId, alertEmails: "" }),
		).rejects.toBeInstanceOf(ForbiddenError);

		const t = await _addAssignmentType(admin, {
			registrationId: regId,
			name: "Cabin",
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
		});
		const row = await registrantOf("seed-person-mike");
		for (const who of [leaderView, mike]) {
			await expect(
				_assign(who, { registrantIds: [row.id], typeId: t.id }),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(
				_checkIn(who, { id: row.id, checkedIn: true }),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(
				_emailEveryone(who, {
					registrationId: regId,
					audience: "confirmed",
					subject: "Hi",
					body: "Hi",
				}),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(
				_exportRoster(who, { registrationId: regId }),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(getCheckIn(who, regId)).rejects.toBeInstanceOf(
				ForbiddenError,
			);
		}
		// Leaders who can view see the assignments board.
		expect((await getAssignmentsBoard(leaderView, regId)).rows).toHaveLength(1);
	});
});

describe("assignments", () => {
	it("places have limits, people move, and families see only shown kinds", async () => {
		const cabin = await _addAssignmentType(admin, {
			registrationId: regId,
			name: "Cabin",
			visibleToAttendees: true,
		});
		const bus = await _addAssignmentType(admin, {
			registrationId: regId,
			name: "Bus",
		});
		const a = await _addAssignmentOption(admin, {
			typeId: cabin.id,
			name: "Cabin A",
			capacity: 1,
		});
		const b = await _addAssignmentOption(admin, {
			typeId: cabin.id,
			name: "Cabin B",
		});
		const bus1 = await _addAssignmentOption(admin, {
			typeId: bus.id,
			name: "Bus 1",
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
		});
		const m = await registrantOf("seed-person-mike");
		const s = await registrantOf("seed-person-sarah");
		await expect(
			_assign(leaderEdit, {
				registrantIds: [m.id, s.id],
				typeId: cabin.id,
				optionId: a.id,
			}),
		).rejects.toThrow(/only 1 spot left/);
		await _assign(leaderEdit, {
			registrantIds: [m.id],
			typeId: cabin.id,
			optionId: a.id,
		});
		await expect(
			_assign(leaderEdit, {
				registrantIds: [s.id],
				typeId: cabin.id,
				optionId: a.id,
			}),
		).rejects.toThrow(/Cabin A is full/);
		// Re-placing someone already there doesn't count against them.
		await _assign(leaderEdit, {
			registrantIds: [m.id],
			typeId: cabin.id,
			optionId: a.id,
		});
		await _assign(leaderEdit, {
			registrantIds: [s.id],
			typeId: cabin.id,
			optionId: b.id,
		});
		await _assign(leaderEdit, {
			registrantIds: [m.id, s.id],
			typeId: bus.id,
			optionId: bus1.id,
		});
		// A place from another kind is refused.
		await expect(
			_assign(leaderEdit, {
				registrantIds: [s.id],
				typeId: cabin.id,
				optionId: bus1.id,
			}),
		).rejects.toThrow();

		const board = await getAssignmentsBoard(leaderEdit, regId);
		expect(board.types[0]?.options.map((o) => o.left)).toEqual([0, null]);
		expect(board.rows.find((r) => r.id === m.id)?.places).toEqual({
			[cabin.id]: a.id,
			[bus.id]: bus1.id,
		});

		// The family sees the cabin, not the bus.
		const page = await getSignupPage(mike, regId);
		expect(page?.assignments["seed-person-mike"]).toEqual(["Cabin: Cabin A"]);

		// Taking Mike out of the cabin frees the spot.
		await _assign(leaderEdit, { registrantIds: [m.id], typeId: cabin.id });
		const after = await getAssignmentsBoard(leaderEdit, regId);
		expect(after.types[0]?.options[0]?.left).toBe(1);
	});
});

describe("forms (waivers)", () => {
	it("members must agree and sign; signed copies keep the old words", async () => {
		const f = await _addAgreement(admin, {
			registrationId: regId,
			title: "Medical release",
			body: "I allow staff to get care for my child.",
		});
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
			}),
		).rejects.toThrow(/agree to "Medical release"/);
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				agreement: { signedName: "", agreed: [f.id] },
			}),
		).rejects.toThrow(/full name/);
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			agreement: { signedName: "Mike Thompson", agreed: [f.id] },
		});
		await _updateAgreement(admin, {
			id: f.id,
			title: "Medical release",
			body: "New words.",
			isActive: true,
		});
		const sub = await db.registrationSubmission.findFirstOrThrow({
			where: { registrationId: regId },
		});
		const forms = await getSubmissionForms(leaderEdit, sub.id);
		expect(forms).toMatchObject([
			{
				signedName: "Mike Thompson",
				body: "I allow staff to get care for my child.",
			},
		]);
		await expect(getSubmissionForms(leaderView, sub.id)).rejects.toBeInstanceOf(
			ForbiddenError,
		);

		// Leaders adding people by hand aren't stopped by forms.
		await _addRegistrants(leaderEdit, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
		});
		expect(await registrantOf("seed-person-pat")).toBeTruthy();
	});

	it("guests are checked before a record is made for them", async () => {
		const ev = await db.registration.findUniqueOrThrow({
			where: { id: regId },
			select: { eventId: true },
		});
		await db.calendar.update({
			where: { id: "seed-calendar-church" },
			data: { isPublic: true },
		});
		// Events pick their own Private / Link only / Public (docs/07 § 108).
		if (ev.eventId)
			await db.event.update({
				where: { id: ev.eventId },
				data: { visibility: "public", hideFromPublic: false },
			});
		const f = await _addAgreement(admin, {
			registrationId: regId,
			title: "Photo release",
			body: "Photos may be used.",
		});
		const guest = {
			firstName: "Gina",
			lastName: "Guest",
			email: "gina@example.com",
			phone: "979-555-0142",
			adult: true,
		};
		await expect(
			_guestSignUp({ registrationId: regId, guest }),
		).rejects.toBeInstanceOf(ValidationError);
		expect(
			await db.person.count({ where: { email: "gina@example.com" } }),
		).toBe(0);
		await _guestSignUp({
			registrationId: regId,
			guest,
			agreement: { signedName: "Gina Guest", agreed: [f.id] },
		});
		expect(
			await db.registrationAgreementSignature.count({
				where: { signedName: "Gina Guest" },
			}),
		).toBe(1);
	});
});

describe("automations", () => {
	it("the tag follows confirmed people, and hand-given tags stay", async () => {
		const tag = await db.tag.create({ data: { name: "Camp 2027" } });
		await _saveAutomations(admin, { id: regId, confirmTagId: tag.id });
		// Capacity 3: Mike's family of 3 is in; Pat waits.
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah", "seed-person-ellie"],
		});
		await _addRegistrants(leaderEdit, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
		});
		const tagged = async () =>
			(
				await db.personTag.findMany({
					where: { tagId: tag.id },
					select: { personId: true },
					orderBy: { personId: "asc" },
				})
			).map((t) => t.personId);
		expect(await tagged()).toEqual([
			"seed-person-ellie",
			"seed-person-mike",
			"seed-person-sarah",
		]);
		// Sarah cancels: her tag comes off and Pat moves up and gets it.
		await _cancelRegistrant(mike, {
			id: (await registrantOf("seed-person-sarah")).id,
		});
		expect(await tagged()).toEqual([
			"seed-person-ellie",
			"seed-person-mike",
			"seed-person-pat",
		]);
		// A tag Mike already had by hand isn't taken by the automation…
		const other = await db.tag.create({ data: { name: "Hand" } });
		await db.personTag.create({
			data: { personId: "seed-person-mike", tagId: other.id },
		});
		// …switching to it gives it to the rest, takes the old one off theirs,
		await _saveAutomations(admin, { id: regId, confirmTagId: other.id });
		expect(await tagged()).toEqual([]);
		await _cancelRegistrant(mike, {
			id: (await registrantOf("seed-person-mike")).id,
		});
		// …and cancelling doesn't remove the one given by hand.
		expect(
			await db.personTag.count({
				where: { personId: "seed-person-mike", tagId: other.id },
			}),
		).toBe(1);
	});

	it("changing the tag needs tags.apply", async () => {
		const tag = await db.tag.create({ data: { name: "X" } });
		const leaderManage: AppUser = {
			...leaderView,
			grants: { registrations: "manage" },
		};
		await expect(
			_saveAutomations(leaderManage, { id: regId, confirmTagId: tag.id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		// Alert emails alone are fine.
		await _saveAutomations(leaderManage, {
			id: regId,
			alertEmails: "office@heartcity.test",
		});
	});

	it("staff alerts count children without naming them", async () => {
		await expect(
			_saveAutomations(admin, { id: regId, alertEmails: "not-an-email" }),
		).rejects.toBeInstanceOf(ValidationError);
		await _saveAutomations(admin, {
			id: regId,
			alertEmails: "office@heartcity.test, Pastor@HeartCity.test",
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-ellie"],
		});
		const alerts = sent.filter((m) => m.subject.startsWith("New registration"));
		expect(alerts.map((m) => m.to).sort()).toEqual([
			"office@heartcity.test",
			"pastor@heartcity.test",
		]);
		expect(alerts[0]?.text).toContain("Mike Thompson registered");
		expect(alerts[0]?.text).toContain("2 people, 1 child");
		expect(alerts[0]?.text).not.toContain("Ellie");
	});

	it("reminders go once to confirmed contacts, on their day", async () => {
		await _addReminder(admin, {
			registrationId: regId,
			daysBefore: 2,
			message: "Bring a sleeping bag.",
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
		});
		sent.length = 0;
		const early = new Date(eventStart.getTime() - 5 * 86400000);
		expect((await runRegistrationReminders(early)).reminders).toBe(0);
		const due = new Date(eventStart.getTime() - 2 * 86400000);
		expect(await runRegistrationReminders(due)).toEqual({
			reminders: 1,
			emails: 1,
		});
		expect(sent[0]).toMatchObject({
			to: "mike@example.com",
			subject: "Reminder: Family Camp",
		});
		expect(sent[0]?.text).toContain("Bring a sleeping bag.");
		expect((await runRegistrationReminders(due)).reminders).toBe(0);
		await expect(
			_addReminder(admin, { registrationId: regId, daysBefore: 45 }),
		).rejects.toThrow(/0 to 30/);
	});
});

describe("event day", () => {
	it("check in confirmed people; waiting people can't be", async () => {
		await _updateRegistration(admin, {
			id: regId,
			capacity: 1,
			waitlistEnabled: true,
			mode: "person",
			cost: "",
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
		});
		const m = await registrantOf("seed-person-mike");
		const s = await registrantOf("seed-person-sarah");
		await _checkIn(leaderEdit, { id: m.id, checkedIn: true });
		await expect(
			_checkIn(leaderEdit, { id: s.id, checkedIn: true }),
		).rejects.toBeInstanceOf(ConflictError);
		let c = await getCheckIn(leaderEdit, regId);
		expect(c).toMatchObject({ total: 1, checkedIn: 1 });
		await _checkIn(leaderEdit, { id: m.id, checkedIn: false });
		c = await getCheckIn(leaderEdit, regId, { q: "thomp" });
		expect(c).toMatchObject({ checkedIn: 0 });
		expect(c.rows).toHaveLength(1);
	});

	it("email everyone writes to each contact once, with a limit", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
		});
		sent.length = 0;
		const res = await _emailEveryone(leaderEdit, {
			registrationId: regId,
			audience: "confirmed",
			subject: "Parking update",
			body: "Park behind the gym.",
		});
		expect(res.count).toBe(1);
		expect(sent.map((m) => m.to)).toEqual(["mike@example.com"]);
		await expect(
			_emailEveryone(leaderEdit, {
				registrationId: regId,
				audience: "waitlisted",
				subject: "x",
				body: "x",
			}),
		).rejects.toThrow(/No one to email/);
		await _emailEveryone(leaderEdit, {
			registrationId: regId,
			audience: "everyone",
			subject: "2",
			body: "2",
		});
		await _emailEveryone(leaderEdit, {
			registrationId: regId,
			audience: "everyone",
			subject: "3",
			body: "3",
		});
		await expect(
			_emailEveryone(leaderEdit, {
				registrationId: regId,
				audience: "everyone",
				subject: "4",
				body: "4",
			}),
		).rejects.toThrow(/wait a bit/);
		expect(
			await db.auditLog.count({
				where: { entityId: regId, action: "registration.emailed" },
			}),
		).toBe(3);
	});

	it("the download hides children from leaders who can't see them", async () => {
		await _addQuestion(admin, {
			registrationId: regId,
			label: "Allergies",
			kind: "text",
		});
		const cabin = await _addAssignmentType(admin, {
			registrationId: regId,
			name: "Cabin",
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-ellie"],
		});
		const opt = await _addAssignmentOption(admin, {
			typeId: cabin.id,
			name: "Cabin A",
		});
		await _assign(admin, {
			registrantIds: [
				(await registrantOf("seed-person-mike")).id,
				(await registrantOf("seed-person-ellie")).id,
			],
			typeId: cabin.id,
			optionId: opt.id,
		});
		const asLeader = await _exportRoster(leaderEdit, { registrationId: regId });
		expect(asLeader.count).toBe(2);
		expect(asLeader.csv).toContain("Cabin");
		expect(asLeader.csv).toContain("Allergies");
		expect(asLeader.csv).toContain("Registration total");
		expect(asLeader.csv).toContain("Child,(hidden)");
		expect(asLeader.csv).not.toContain("Ellie");
		const asAdmin = await _exportRoster(admin, { registrationId: regId });
		expect(asAdmin.csv).toContain("Ellie");
		expect(asAdmin.filename).toMatch(/^family-camp-\d{4}-\d{2}-\d{2}\.csv$/);
		expect(
			await db.auditLog.count({
				where: { entityId: regId, action: "registration.exported" },
			}),
		).toBe(2);
	});
});
