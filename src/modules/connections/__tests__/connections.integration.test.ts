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
import { _createRegistration, _signUp } from "@/modules/registrations/actions";
import {
	getGuestSignupPage,
	getSignupPage,
	listRegistrations,
} from "@/modules/registrations/queries";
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
	return (
		await _createStandaloneRegistration(admin, {
			name: "Summer Camp",
			description: "A week away.",
			startDate: "2027-06-14",
			endDate: "2027-06-18",
			...over,
		})
	).id;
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
