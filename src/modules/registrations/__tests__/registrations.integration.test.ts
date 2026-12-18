// Registrations against a real database (docs/07 § 31): turning sign-ups on
// for a calendar event, signing up yourself and your family, the waitlist
// moving up, the sign-up window, and who may see what (children hidden).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createEvent, _decideEvent } from "@/modules/calendar/actions";
import { listEventsInRange } from "@/modules/calendar/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addQuestion,
	_addRegistrants,
	_cancelRegistrant,
	_confirmRegistrant,
	_createRegistration,
	_deleteRegistration,
	_publishRegistration,
	_setRegistrationClosed,
	_setRegistrationVisibility,
	_signUp,
	_updateRegistration,
} from "../actions";
import {
	_removeRegistrationImage,
	_setRegistrationImage,
} from "../image-actions";
import {
	getEventSignups,
	getRoster,
	getSignupPage,
	listRegistrations,
} from "../queries";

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
const unlinked: AppUser = { ...mike, personId: null };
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
const leaderManage: AppUser = {
	...leaderView,
	grants: { registrations: "manage", calendar: "manage" },
};

let eventId: string;
let regId: string;

async function newEvent(name = "Family Picnic", date = "2027-01-09") {
	const e = await _createEvent(admin, {
		name,
		calendarId: "seed-calendar-church",
		allDay: false,
		startDate: date,
		startTime: "11:00",
		endTime: "14:00",
	});
	return e.id;
}

async function settings(over: Record<string, unknown> = {}) {
	await _updateRegistration(admin, {
		id: regId,
		waitlistEnabled: true,
		mode: "person",
		cost: "",
		...over,
	});
}

async function statusOf(personId: string) {
	const r = await db.registrant.findUnique({
		where: { registrationId_personId: { registrationId: regId, personId } },
		select: { status: true, id: true },
	});
	return r?.status ?? null;
}

beforeEach(async () => {
	await resetTestDb();
	// Ellie is 8 → a protected child.
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2018-06-01T12:00:00Z") },
	});
	eventId = await newEvent();
	regId = (await _createRegistration(admin, { eventId })).id;
	await _publishRegistration(admin, { id: regId, published: true });
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("connected to the calendar", () => {
	it("marks the event as taking sign-ups and shows counts on it", async () => {
		const evs = await listEventsInRange(
			admin,
			new Date("2027-01-01T00:00:00Z"),
			new Date("2027-02-01T00:00:00Z"),
		);
		expect(evs.find((e) => e.id === eventId)?.signups).toBe(true);
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		const card = await getEventSignups(eventId);
		expect(card).toMatchObject({
			id: regId,
			confirmed: 1,
			window: { open: true },
		});
	});

	it("creating twice returns the same registration; off then on keeps people", async () => {
		expect((await _createRegistration(admin, { eventId })).id).toBe(regId);
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		await _deleteRegistration(admin, { id: regId });
		expect(await getEventSignups(eventId)).toBeNull();
		const evs = await listEventsInRange(
			admin,
			new Date("2027-01-01T00:00:00Z"),
			new Date("2027-02-01T00:00:00Z"),
		);
		expect(evs.find((e) => e.id === eventId)?.signups).toBe(false);
		expect((await _createRegistration(admin, { eventId })).id).toBe(regId);
		expect(await statusOf("seed-person-mike")).toBe("confirmed");
	});

	it("services can take sign-ups now (docs/07 § 79)", async () => {
		const r = await _createRegistration(admin, {
			eventId: "seed-event-sunday",
		});
		expect(r.id).toBeTruthy();
	});

	it("sign-ups wait for approval on a pending event", async () => {
		await db.calendar.update({
			where: { id: "seed-calendar-church" },
			data: { requiresApproval: true },
		});
		// A calendar editor (not an approver) asks for the event.
		const pending = await _createEvent(
			{ ...leaderView, grants: { calendar: "edit" } },
			{
				name: "Lock-In",
				calendarId: "seed-calendar-church",
				allDay: false,
				startDate: "2027-01-22",
				startTime: "19:00",
				endTime: "23:00",
			},
		);
		const r = await _createRegistration(admin, { eventId: pending.id });
		await _publishRegistration(admin, { id: r.id, published: true });
		await expect(
			_signUp(mike, {
				registrationId: r.id,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ConflictError);
		// Members can't even see it yet; leaders can.
		expect(await getSignupPage(mike, r.id)).toBeNull();
		expect((await getSignupPage(leaderView, r.id))?.window).toEqual({
			open: false,
			reason: "pending",
		});
		await _decideEvent(admin, { id: pending.id, decision: "approve" });
		const res = await _signUp(mike, {
			registrationId: r.id,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		expect(res.confirmed).toEqual(["Mike Thompson"]);
	});
});

describe("drafts and publishing (docs/07 § 97)", () => {
	it("new registrations start as drafts; nobody can sign up or see them", async () => {
		const other = await newEvent("Youth Camp", "2027-01-20");
		const draftId = (await _createRegistration(admin, { eventId: other })).id;
		const row = await db.registration.findUnique({
			where: { id: draftId },
			select: { publishedAt: true },
		});
		expect(row?.publishedAt).toBeNull();
		await expect(
			_signUp(mike, {
				registrationId: draftId,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toThrow();
		expect(await getEventSignups(other)).toBeNull();
		expect(
			await getEventSignups(other, new Date(), { includeDrafts: true }),
		).toMatchObject({ id: draftId });
		const forMember = await listRegistrations(mike, new Date());
		expect(forMember.some((r) => r.id === draftId)).toBe(false);
		const forAdmin = await listRegistrations(admin, new Date());
		expect(forAdmin.find((r) => r.id === draftId)?.draft).toBe(true);
	});

	it("publishing needs registration.manage and is audited", async () => {
		const other = await newEvent("Youth Camp", "2027-01-20");
		const draftId = (await _createRegistration(admin, { eventId: other })).id;
		await expect(
			_publishRegistration(leaderEdit, { id: draftId, published: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_publishRegistration(mike, { id: draftId, published: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _publishRegistration(leaderManage, { id: draftId, published: true });
		await _signUp(mike, {
			registrationId: draftId,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		const log = await db.auditLog.findMany({
			where: { entityId: draftId, action: "registration.published" },
		});
		expect(log).toHaveLength(1);
	});

	it("back to a draft only while nobody has signed up", async () => {
		const other = await newEvent("Youth Camp", "2027-01-20");
		const id = (await _createRegistration(admin, { eventId: other })).id;
		await _publishRegistration(admin, { id, published: true });
		await _publishRegistration(admin, { id, published: false });
		expect(
			(await db.registration.findUnique({ where: { id } }))?.publishedAt,
		).toBeNull();
		await _publishRegistration(admin, { id, published: true });
		await _signUp(mike, {
			registrationId: id,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		await expect(
			_publishRegistration(admin, { id, published: false }),
		).rejects.toBeInstanceOf(ConflictError);
	});
});

describe("Private / Link only / Public (docs/07 § 108)", () => {
	it("leaders test a Private one; members can't", async () => {
		const other = await newEvent("Youth Camp", "2027-01-20");
		const id = (await _createRegistration(admin, { eventId: other })).id;
		const page = await getSignupPage(admin, id);
		expect(page?.visibility).toBe("private");
		expect(page?.window.open).toBe(true);
		expect(await getSignupPage(mike, id)).toBeNull();
		await _signUp(admin, {
			registrationId: id,
			personIds: ["seed-person-admin"],
			answers: {},
		});
		await expect(
			_signUp(mike, {
				registrationId: id,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ConflictError);
		// A test sign-up blocks going back to Private until it's removed.
		await _setRegistrationVisibility(admin, { id, visibility: "link" });
		await expect(
			_setRegistrationVisibility(admin, { id, visibility: "private" }),
		).rejects.toBeInstanceOf(ConflictError);
	});

	it("Link only opens by link but isn't listed; Public is listed; audited", async () => {
		const other = await newEvent("Youth Camp", "2027-01-20");
		const id = (await _createRegistration(admin, { eventId: other })).id;
		await expect(
			_setRegistrationVisibility(leaderEdit, { id, visibility: "public" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _setRegistrationVisibility(leaderManage, { id, visibility: "link" });
		expect((await getSignupPage(mike, id))?.visibility).toBe("link");
		expect(
			(await listRegistrations(mike, new Date())).some((r) => r.id === id),
		).toBe(false);
		await _setRegistrationVisibility(admin, { id, visibility: "public" });
		expect(
			(await listRegistrations(mike, new Date())).some((r) => r.id === id),
		).toBe(true);
		await _setRegistrationVisibility(admin, { id, visibility: "private" });
		expect(
			(await db.registration.findUnique({ where: { id } }))?.publishedAt,
		).toBeNull();
		const log = await db.auditLog.findMany({
			where: { entityId: id, action: "registration.visibility_changed" },
			orderBy: { createdAt: "asc" },
		});
		expect(log.map((l) => (l.metadata as { to: string }).to)).toEqual([
			"link",
			"public",
			"private",
		]);
	});
});

describe("its own picture (docs/07 § 97)", () => {
	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
	const fake = () => {
		const stored: string[] = [];
		const removed: string[] = [];
		return {
			stored,
			removed,
			deps: {
				store: async (key: string) => {
					stored.push(key);
				},
				remove: async (key: string) => {
					removed.push(key);
				},
				configured: () => true,
			},
		};
	};

	it("managers add, change and remove it; it wins over the event's", async () => {
		await db.event.update({
			where: { id: eventId },
			data: { imageKey: "events/e/pic.jpg" },
		});
		let rows = await listRegistrations(admin, new Date());
		expect(rows.find((r) => r.id === regId)?.imageKey).toBe("events/e/pic.jpg");
		const f = fake();
		const { key } = await _setRegistrationImage(
			admin,
			{ registrationId: regId, bytes: jpeg },
			f.deps,
		);
		expect(key).toMatch(new RegExp(`^registrations/${regId}/`));
		rows = await listRegistrations(mike, new Date());
		expect(rows.find((r) => r.id === regId)?.imageKey).toBe(key);
		const second = await _setRegistrationImage(
			admin,
			{ registrationId: regId, bytes: jpeg },
			f.deps,
		);
		expect(f.removed).toEqual([key]);
		await _removeRegistrationImage(
			admin,
			{ registrationId: regId },
			{ remove: f.deps.remove },
		);
		expect(f.removed).toEqual([key, second.key]);
		rows = await listRegistrations(admin, new Date());
		expect(rows.find((r) => r.id === regId)?.imageKey).toBe("events/e/pic.jpg");
		const log = await db.auditLog.count({
			where: { entityId: regId, action: "registration.image_changed" },
		});
		expect(log).toBe(2);
	});

	it("needs registration.manage and a real JPEG", async () => {
		const f = fake();
		await expect(
			_setRegistrationImage(
				leaderEdit,
				{ registrationId: regId, bytes: jpeg },
				f.deps,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_removeRegistrationImage(mike, { registrationId: regId }, f.deps),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setRegistrationImage(
				admin,
				{ registrationId: regId, bytes: new Uint8Array([1, 2, 3, 4]) },
				f.deps,
			),
		).rejects.toBeInstanceOf(ValidationError);
		expect(f.stored).toEqual([]);
	});
});

describe("who can do what", () => {
	it("only registration.manage turns sign-ups on and changes settings", async () => {
		const other = await newEvent("Other", "2027-01-10");
		for (const u of [mike, leaderView, leaderEdit]) {
			await expect(
				_createRegistration(u, { eventId: other }),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(
				_updateRegistration(u, { id: regId, mode: "person", cost: "" }),
			).rejects.toBeInstanceOf(ForbiddenError);
		}
		await expect(
			_createRegistration(leaderManage, { eventId: other }),
		).resolves.toBeTruthy();
	});

	it("members sign up themselves and their household — nobody else", async () => {
		const res = await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah", "seed-person-ellie"],
			answers: {},
		});
		expect(res.confirmed).toHaveLength(3);
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-pat"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		// Pat isn't in the Thompson household.
		await expect(
			_signUp(pat, {
				registrationId: regId,
				personIds: ["seed-person-jordan"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		// No person record → can't sign anyone up.
		await expect(
			_signUp(unlinked, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("a member cancels only their own family", async () => {
		await _signUp(pat, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			answers: {},
		});
		const patRow = await db.registrant.findFirstOrThrow({
			where: { personId: "seed-person-pat" },
		});
		await expect(
			_cancelRegistrant(mike, { id: patRow.id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _cancelRegistrant(pat, { id: patRow.id });
		expect(await statusOf("seed-person-pat")).toBe("cancelled");
	});

	it("leaders with edit add people; children need people.read_minors", async () => {
		await expect(
			_addRegistrants(leaderView, {
				registrationId: regId,
				personIds: ["seed-person-pat"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _addRegistrants(leaderEdit, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			answers: {},
		});
		expect(await statusOf("seed-person-pat")).toBe("confirmed");
		await expect(
			_addRegistrants(leaderEdit, {
				registrationId: regId,
				personIds: ["seed-person-ellie"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _addRegistrants(admin, {
			registrationId: regId,
			personIds: ["seed-person-ellie"],
			answers: {},
		});
		expect(await statusOf("seed-person-ellie")).toBe("confirmed");
	});

	it("roster: view needed; answers need edit; children hidden without read_minors", async () => {
		const q = await _addQuestion(admin, {
			registrationId: regId,
			label: "Allergic to anything?",
			kind: "text",
			required: false,
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-ellie"],
			answers: {
				"seed-person-mike": { [q.id]: "no" },
				"seed-person-ellie": { [q.id]: "peanuts" },
			},
		});
		await expect(getRoster(mike, regId)).rejects.toBeInstanceOf(ForbiddenError);

		const viewOnly = await getRoster(leaderView, regId);
		expect(viewOnly?.showAnswers).toBe(false);
		const ellieV = viewOnly?.rows.find((r) => r.isChild);
		expect(ellieV).toMatchObject({
			name: "Child (hidden)",
			hidden: true,
			personId: null,
		});
		expect(
			viewOnly?.rows.every((r) => Object.keys(r.answers).length === 0),
		).toBe(true);

		const edit = await getRoster(leaderEdit, regId);
		expect(
			edit?.rows.find((r) => r.name === "Mike Thompson")?.answers[q.id],
		).toBe("no");
		expect(edit?.rows.find((r) => r.isChild)?.answers).toEqual({});

		const full = await getRoster(admin, regId);
		const ellie = full?.rows.find((r) => r.isChild);
		expect(ellie).toMatchObject({ name: "Ellie Thompson", hidden: false });
		expect(ellie?.answers[q.id]).toBe("peanuts");
	});
});

describe("spots and the waitlist", () => {
	it("fills, then waitlists, then moves people up when someone cancels", async () => {
		await settings({ capacity: 2 });
		await _signUp(pat, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			answers: {},
		});
		const res = await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
			answers: {},
		});
		// Person mode: Mike takes the last spot, Sarah waits.
		expect(res).toMatchObject({
			confirmed: ["Mike Thompson"],
			waitlisted: ["Sarah Thompson"],
		});
		const page = await getSignupPage(mike, regId);
		expect(
			page?.mine.find((m) => m.personId === "seed-person-sarah")?.position,
		).toBe(1);

		const patRow = await db.registrant.findFirstOrThrow({
			where: { personId: "seed-person-pat" },
		});
		await _cancelRegistrant(pat, { id: patRow.id });
		expect(await statusOf("seed-person-sarah")).toBe("confirmed");
	});

	it("family mode keeps the family together (all in or all waiting)", async () => {
		await settings({ capacity: 2, mode: "family" });
		await _signUp(pat, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			answers: {},
		});
		const res = await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah", "seed-person-ellie"],
			answers: {},
		});
		expect(res.confirmed).toEqual([]);
		expect(res.waitlisted).toHaveLength(3);
		// One spot more isn't enough; two more is.
		await settings({ capacity: 3, mode: "family" });
		expect(await statusOf("seed-person-mike")).toBe("waitlisted");
		await settings({ capacity: 4, mode: "family" });
		for (const id of [
			"seed-person-mike",
			"seed-person-sarah",
			"seed-person-ellie",
		]) {
			expect(await statusOf(id)).toBe("confirmed");
		}
	});

	it("no waitlist → full is full", async () => {
		await settings({ capacity: 1, waitlistEnabled: false });
		await _signUp(pat, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			answers: {},
		});
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ConflictError);
	});

	it("leaders can let someone in past capacity", async () => {
		await settings({ capacity: 1 });
		await _signUp(pat, {
			registrationId: regId,
			personIds: ["seed-person-pat"],
			answers: {},
		});
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		const row = await db.registrant.findFirstOrThrow({
			where: { personId: "seed-person-mike" },
		});
		await expect(
			_confirmRegistrant(leaderView, { id: row.id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _confirmRegistrant(leaderEdit, { id: row.id });
		expect(await statusOf("seed-person-mike")).toBe("confirmed");
	});

	it("can't sign the same person up twice; can come back after cancelling", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toBeInstanceOf(ConflictError);
		const row = await db.registrant.findFirstOrThrow({
			where: { personId: "seed-person-mike" },
		});
		await _cancelRegistrant(mike, { id: row.id });
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		expect(await statusOf("seed-person-mike")).toBe("confirmed");
	});

	it("two people racing for the last spot: one gets it, one waits", async () => {
		await settings({ capacity: 1 });
		const [a, b] = await Promise.all([
			_signUp(pat, {
				registrationId: regId,
				personIds: ["seed-person-pat"],
				answers: {},
			}),
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		]);
		expect(a.confirmed.length + b.confirmed.length).toBe(1);
		expect(a.waitlisted.length + b.waitlisted.length).toBe(1);
	});
});

describe("window and questions", () => {
	it("closed, not yet open, and ended all refuse sign-ups", async () => {
		await _setRegistrationClosed(admin, { id: regId, isClosed: true });
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toThrow("Sign-ups are closed.");
		await _setRegistrationClosed(admin, { id: regId, isClosed: false });

		await settings({ opensAt: "2027-01-05T09:00" });
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toThrow("haven't opened");

		await settings({ closesAt: "2026-12-01T09:00" });
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toThrow("ended");
		// Members only see open ones (or ones they're in) in the list.
		expect(await listRegistrations(mike)).toEqual([]);
		expect((await listRegistrations(leaderView)).map((r) => r.id)).toContain(
			regId,
		);
	});

	it("required answers are checked for each person", async () => {
		const q = await _addQuestion(admin, {
			registrationId: regId,
			label: "T-shirt size",
			kind: "choice",
			options: "S\nM\nL",
			required: true,
		});
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike", "seed-person-sarah"],
				answers: { "seed-person-mike": { [q.id]: "M" } },
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_signUp(mike, {
				registrationId: regId,
				personIds: ["seed-person-mike"],
				answers: { "seed-person-mike": { [q.id]: "XXL" } },
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike", "seed-person-sarah"],
			answers: {
				"seed-person-mike": { [q.id]: "M" },
				"seed-person-sarah": { [q.id]: "S" },
			},
		});
		const answers = await db.registrationAnswer.findMany({
			where: { questionId: q.id },
			orderBy: { value: "asc" },
		});
		expect(answers.map((a) => a.value)).toEqual(["M", "S"]);
	});

	it("records sign-ups in the audit log", async () => {
		await _signUp(mike, {
			registrationId: regId,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		const log = await db.auditLog.findFirst({
			where: { action: "registrant.signed_up", entityId: regId },
		});
		expect(log?.actorUserId).toBe("seed-user-member");
	});
});
