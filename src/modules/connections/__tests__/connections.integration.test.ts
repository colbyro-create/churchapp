// Connections against a real database (docs/07 § 79): registrations on
// their own, connecting / disconnecting a calendar event, check-ins, a
// service plan for an event, and who may do what.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createEvent, _deleteEvent } from "@/modules/calendar/actions";
import {
	_createStandaloneRegistration,
	_updateRegistrationAbout,
} from "@/modules/registrations/about-actions";
import {
	_archiveRegistration,
	_createRegistration,
	_deleteRegistration,
	_signUp,
} from "@/modules/registrations/actions";
import {
	getGuestSignupPage,
	getSignupPage,
	listRegistrations,
} from "@/modules/registrations/queries";
import { listPublicEvents } from "@/modules/sharing/public";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_connectCheckinEvent,
	_connectEventRegistration,
	_connectRegistrationCheckin,
	_createCheckinForEvent,
	_disconnectRegistrationEvent,
	_makePlanForEvent,
} from "../actions";
import {
	connectionsForCheckin,
	connectionsForEvent,
	connectionsForRegistration,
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
const mike: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-mike",
};
const leaderView: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { registrations: "view", calendar: "view" },
};

const NOW = new Date("2026-12-13T18:00:00Z");

async function newEvent(name = "Family Picnic", date = "2027-01-09") {
	return (
		await _createEvent(admin, {
			name,
			calendarId: "seed-calendar-church",
			allDay: false,
			startDate: date,
			startTime: "11:00",
			endTime: "14:00",
		})
	).id;
}

async function camp(over: Record<string, unknown> = {}) {
	const { id } = await _createStandaloneRegistration(admin, {
		name: "Summer Camp",
		description: "A week away.",
		startDate: "2027-06-14",
		endDate: "2027-06-18",
		...over,
	});
	await publish(id);
	return id;
}

/** New registrations start as drafts (docs/07 § 97). */
async function publish(id: string) {
	await db.registration.update({
		where: { id },
		data: { publishedAt: new Date() },
	});
}

beforeEach(async () => {
	await resetTestDb();
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("registrations on their own", () => {
	it("are made without a calendar event and listed for members", async () => {
		const id = await camp();
		const r = await db.registration.findUniqueOrThrow({ where: { id } });
		expect(r.eventId).toBeNull();
		expect(r.allDay).toBe(true);
		expect(await db.event.count({ where: { name: "Summer Camp" } })).toBe(0);

		const page = await getSignupPage(mike, id, NOW);
		expect(page?.event.name).toBe("Summer Camp");
		expect(page?.event.id).toBeNull();
		expect(page?.window.open).toBe(true);
		const rows = await listRegistrations(mike, NOW);
		expect(rows.map((x) => x.id)).toContain(id);

		// Members can sign up.
		await _signUp(mike, {
			registrationId: id,
			personIds: ["seed-person-mike"],
			answers: {},
		});
		expect(await db.registrant.count({ where: { registrationId: id } })).toBe(
			1,
		);
	});

	it("hidden from the app list when asked; guests only when allowed", async () => {
		const id = await camp({ showInApp: false });
		expect((await listRegistrations(mike, NOW)).map((x) => x.id)).not.toContain(
			id,
		);
		// Still reachable with the link.
		expect(await getSignupPage(mike, id, NOW)).not.toBeNull();
		expect(await getGuestSignupPage(id, NOW)).toBeNull();
		await _updateRegistrationAbout(admin, {
			id,
			name: "Summer Camp",
			showInApp: false,
			guestsAllowed: true,
		});
		expect((await getGuestSignupPage(id, NOW))?.event.name).toBe("Summer Camp");
	});

	it("needs a name and registration.manage", async () => {
		await expect(
			_createStandaloneRegistration(admin, { name: "" }),
		).rejects.toThrow();
		await expect(
			_createStandaloneRegistration(leaderView, { name: "Camp" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_createStandaloneRegistration(mike, { name: "Camp" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("registration ↔ calendar event", () => {
	it("connects, takes the event's dates, and disconnects keeping them", async () => {
		const id = await camp({ startDate: "", endDate: "" });
		const eventId = await newEvent("Camp Kickoff", "2027-02-06");
		await _connectEventRegistration(admin, { eventId, registrationId: id });

		const page = await getSignupPage(mike, id, NOW);
		expect(page?.event.id).toBe(eventId);
		expect(page?.event.name).toBe("Summer Camp"); // its own name wins
		expect(page?.event.startsAt?.toISOString()).toBe(
			"2027-02-06T17:00:00.000Z",
		);
		const ec = await connectionsForEvent(admin, eventId);
		expect(ec?.registration?.id).toBe(id);
		expect((await connectionsForRegistration(admin, id))?.event?.id).toBe(
			eventId,
		);

		await _disconnectRegistrationEvent(admin, { registrationId: id });
		const r = await db.registration.findUniqueOrThrow({ where: { id } });
		expect(r.eventId).toBeNull();
		expect(r.startsAt?.toISOString()).toBe("2027-02-06T17:00:00.000Z");
		expect(
			(await connectionsForEvent(admin, eventId))?.registration,
		).toBeNull();
	});

	it("one registration per event", async () => {
		const eventId = await newEvent();
		await _createRegistration(admin, { eventId });
		const id = await camp();
		await expect(
			_connectEventRegistration(admin, { eventId, registrationId: id }),
		).rejects.toBeInstanceOf(ConflictError);
	});

	it("deleting the event keeps the registration, on its own", async () => {
		const eventId = await newEvent("Marriage Night", "2027-01-30");
		const { id } = await _createRegistration(admin, { eventId });
		await _deleteEvent(admin, { id: eventId, scope: "one" });
		const r = await db.registration.findUniqueOrThrow({ where: { id } });
		expect(r.eventId).toBeNull();
		expect(r.deletedAt).toBeNull();
		expect(r.name).toBe("Marriage Night");
		expect(r.startsAt?.toISOString()).toBe("2027-01-30T17:00:00.000Z");
	});

	it("only registration.manage may connect", async () => {
		const eventId = await newEvent();
		const id = await camp();
		await expect(
			_connectEventRegistration(leaderView, { eventId, registrationId: id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_disconnectRegistrationEvent(mike, { registrationId: id }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("check-ins and services", () => {
	it("a new check-in for an event follows the event", async () => {
		const eventId = await newEvent("Youth Lock-In", "2027-01-22");
		const { id } = await _createCheckinForEvent(admin, { eventId });
		const c = await db.checkinEvent.findUniqueOrThrow({ where: { id } });
		expect(c.calendarEventId).toBe(eventId);
		expect((await connectionsForEvent(admin, eventId))?.checkins[0]?.id).toBe(
			id,
		);
		expect((await connectionsForCheckin(admin, id))?.event?.id).toBe(eventId);

		await _connectCheckinEvent(admin, { checkinEventId: id, eventId: null });
		expect(
			(await db.checkinEvent.findUniqueOrThrow({ where: { id } }))
				.calendarEventId,
		).toBeNull();
	});

	it("a registration connects to a check-in", async () => {
		const id = await camp();
		const c = await db.checkinEvent.findFirstOrThrow({
			where: { archivedAt: null },
		});
		await _connectRegistrationCheckin(admin, {
			registrationId: id,
			checkinEventId: c.id,
		});
		expect(
			(await connectionsForRegistration(admin, id))?.checkins.map((x) => x.id),
		).toContain(c.id);
		expect(
			(await connectionsForCheckin(admin, c.id))?.registrations.map(
				(x) => x.id,
			),
		).toContain(id);
		await _connectRegistrationCheckin(admin, {
			registrationId: id,
			checkinEventId: null,
		});
		expect(
			(await db.registration.findUniqueOrThrow({ where: { id } }))
				.checkinEventId,
		).toBeNull();
	});

	it("a calendar event gets a service plan", async () => {
		const eventId = await newEvent("Christmas Eve", "2026-12-24");
		const { planId } = await _makePlanForEvent(admin, { eventId });
		const p = await db.servicePlan.findUniqueOrThrow({
			where: { id: planId },
			include: { event: true },
		});
		expect(p.eventId).toBe(eventId);
		expect(p.title).toBe("Christmas Eve");
		expect(p.event.eventType).toBe("service");
		// Asking again returns the same plan.
		expect((await _makePlanForEvent(admin, { eventId })).planId).toBe(planId);
	});

	it("check-in and plan changes need their own permissions", async () => {
		const eventId = await newEvent();
		await expect(
			_createCheckinForEvent(leaderView, { eventId }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_makePlanForEvent(leaderView, { eventId }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_connectRegistrationCheckin(mike, {
				registrationId: "x",
				checkinEventId: null,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("delete and archive (docs/07 § 80)", () => {
	it("deletes a registration on its own", async () => {
		const id = await camp();
		const r = await _deleteRegistration(admin, { id });
		expect(r.eventId).toBeNull();
		expect(
			(await db.registration.findUniqueOrThrow({ where: { id } })).deletedAt,
		).not.toBeNull();
		expect(
			(await listRegistrations(admin, NOW)).map((x) => x.id),
		).not.toContain(id);
		await expect(_deleteRegistration(admin, { id })).rejects.toThrow();
	});

	it("archives: closed, off the lists, on the Archived list; brought back", async () => {
		const id = await camp();
		await _archiveRegistration(admin, { id, archived: true });
		const row = await db.registration.findUniqueOrThrow({ where: { id } });
		expect(row.archivedAt).not.toBeNull();
		expect(row.isClosed).toBe(true);
		expect(
			(await listRegistrations(admin, NOW)).map((x) => x.id),
		).not.toContain(id);
		expect((await listRegistrations(mike, NOW)).map((x) => x.id)).not.toContain(
			id,
		);
		expect(
			(await listRegistrations(admin, NOW, { archived: true })).map(
				(x) => x.id,
			),
		).toEqual([id]);
		// Members never get the archived list.
		expect(
			await listRegistrations(mike, NOW, { archived: true }),
		).not.toContainEqual(expect.objectContaining({ id }));
		expect((await getSignupPage(mike, id, NOW))?.window.open).toBe(false);
		await expect(
			_signUp(mike, {
				registrationId: id,
				personIds: ["seed-person-mike"],
				answers: {},
			}),
		).rejects.toThrow();

		await _archiveRegistration(admin, { id, archived: false });
		expect(
			(await db.registration.findUniqueOrThrow({ where: { id } })).archivedAt,
		).toBeNull();
		expect((await listRegistrations(admin, NOW)).map((x) => x.id)).toContain(
			id,
		);
		const kinds = await db.auditLog.findMany({
			where: { entityId: id, action: { startsWith: "registration." } },
			select: { action: true },
		});
		expect(kinds.map((k) => k.action)).toEqual(
			expect.arrayContaining([
				"registration.archived",
				"registration.unarchived",
			]),
		);
	});

	it("needs registration.manage", async () => {
		const id = await camp();
		for (const u of [leaderView, mike]) {
			await expect(
				_archiveRegistration(u, { id, archived: true }),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(_deleteRegistration(u, { id })).rejects.toBeInstanceOf(
				ForbiddenError,
			);
		}
	});
});

describe("featured on the members Home (docs/07 § 85)", () => {
	it("saves the Featured box on events and registrations", async () => {
		await db.calendar.update({
			where: { id: "seed-calendar-church" },
			data: { isPublic: true },
		});
		const plain = await newEvent("Plain Night", "2027-01-09");
		const { id: starId } = await _createEvent(admin, {
			name: "Easter Egg Hunt",
			calendarId: "seed-calendar-church",
			allDay: false,
			startDate: "2027-01-16",
			startTime: "10:00",
			endTime: "12:00",
			featured: true,
		});
		const events = await listPublicEvents(
			NOW,
			new Date("2027-12-31T00:00:00Z"),
			{ featured: true },
		);
		expect(events.map((e) => e.id)).toEqual([starId]);
		expect(events[0].featured).toBe(true);
		expect(events.some((e) => e.id === plain)).toBe(false);

		const id = await camp({ featured: true });
		let rows = await listRegistrations(mike, NOW);
		expect(rows.find((r) => r.id === id)?.featured).toBe(true);

		await _updateRegistrationAbout(admin, {
			id,
			name: "Summer Camp",
			startDate: "2027-06-14",
			endDate: "2027-06-18",
			featured: false,
		});
		rows = await listRegistrations(mike, NOW);
		expect(rows.find((r) => r.id === id)?.featured).toBe(false);

		// A registration on a featured event counts as featured.
		const { id: eggs } = await _createRegistration(admin, { eventId: starId });
		await publish(eggs);
		rows = await listRegistrations(mike, NOW);
		expect(rows.find((r) => r.id === eggs)?.featured).toBe(true);
	});
});
