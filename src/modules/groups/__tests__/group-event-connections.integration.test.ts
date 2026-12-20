// Group event connections + sharing (docs/07 § 112) against a real
// database: on the calendar (kept in step both ways), a registration, a
// check-in, share links for outsiders and guests.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _deleteEvent, _moveEvent } from "@/modules/calendar/actions";
import { connectionsForEvent } from "@/modules/connections/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _addGroupMember, _createGroup } from "../actions";
import {
	_deleteGroupEvent,
	_guestRsvpGroupEvent,
	_rsvpGroupEvent,
	_saveGroupEvent,
} from "../event-actions";
import {
	_newCheckinForGroupEvent,
	_newRegistrationForGroupEvent,
	_putGroupEventOnCalendar,
	_takeGroupEventOffCalendar,
} from "../event-connect-actions";
import { getGroupEventConnections } from "../event-connect-queries";
import { getGroupEvent, getPublicGroupEvent } from "../event-queries";

const today = new Date("2026-12-10T12:00:00Z");
const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
/** Not in the group. */
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const pat: AppUser = { ...member, id: "u-pat", personId: "seed-person-pat" };

let groupId: string;
let eventId: string;

const form = (over: Record<string, unknown> = {}) => ({
	groupId,
	name: "Contend Men's Breakfast",
	date: "2027-01-16",
	start: "08:00",
	end: "09:30",
	location: "Fellowship Hall",
	askRsvp: "on",
	allowGuests: "on",
	...over,
});

beforeEach(async () => {
	await resetTestDb();
	await db.user.create({
		data: {
			id: "u-pat",
			email: "pat@test.local",
			firstName: "T",
			lastName: "U",
			role: "member",
		},
	});
	({ id: groupId } = await _createGroup(admin, {
		name: "Contend Men's",
		joinMode: "request",
	}));
	await db.group.update({
		where: { id: groupId },
		data: { visibility: "link" },
	});
	await _addGroupMember(
		admin,
		{ groupId, personId: "seed-person-pat", role: "leader" },
		today,
	);
	({ id: eventId } = await _saveGroupEvent(pat, form()));
});
afterAll(disconnectTestDb);

describe("on the church calendar", () => {
	it("puts it on the calendar with the same details; leaders without calendar access can't", async () => {
		await expect(
			_putGroupEventOnCalendar(pat, {
				eventId,
				calendarId: "seed-calendar-ministries",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		const { calendarEventId } = await _putGroupEventOnCalendar(admin, {
			eventId,
			calendarId: "seed-calendar-ministries",
		});
		const cal = await db.event.findUniqueOrThrow({
			where: { id: calendarEventId },
		});
		const g = await db.groupEvent.findUniqueOrThrow({ where: { id: eventId } });
		expect(cal.name).toBe("Contend Men's Breakfast");
		expect(cal.location).toBe("Fellowship Hall");
		expect(cal.startsAt.getTime()).toBe(g.startsAt.getTime());
		expect(cal.endsAt?.getTime()).toBe(g.endsAt.getTime());
		expect(g.calendarEventId).toBe(calendarEventId);
		await expect(
			_putGroupEventOnCalendar(admin, {
				eventId,
				calendarId: "seed-calendar-ministries",
			}),
		).rejects.toBeInstanceOf(ConflictError);
		// The calendar event's Connections show the group event.
		const conn = await connectionsForEvent(admin, calendarEventId);
		expect(conn?.group?.href).toBe(`/groups/${groupId}/events/${eventId}`);
	});

	it("keeps them in step both ways, and lets go when the calendar event is deleted", async () => {
		const { calendarEventId } = await _putGroupEventOnCalendar(admin, {
			eventId,
			calendarId: "seed-calendar-ministries",
		});
		// Edit in Groups → calendar follows (a group leader can do this).
		await _saveGroupEvent(
			pat,
			form({ id: eventId, name: "Men's Breakfast", start: "07:30" }),
		);
		let cal = await db.event.findUniqueOrThrow({
			where: { id: calendarEventId },
		});
		let g = await db.groupEvent.findUniqueOrThrow({ where: { id: eventId } });
		expect(cal.name).toBe("Men's Breakfast");
		expect(cal.startsAt.getTime()).toBe(g.startsAt.getTime());
		// Move on the calendar → group event follows, same length.
		await _moveEvent(admin, {
			id: calendarEventId,
			date: "2027-01-23",
			time: "08:00",
		});
		g = await db.groupEvent.findUniqueOrThrow({ where: { id: eventId } });
		cal = await db.event.findUniqueOrThrow({ where: { id: calendarEventId } });
		expect(g.startsAt.getTime()).toBe(cal.startsAt.getTime());
		expect(g.endsAt.getTime() - g.startsAt.getTime()).toBe(120 * 60_000);
		// Deleted on the calendar → the group event stays, just unlinked.
		await _deleteEvent(admin, { id: calendarEventId, scope: "one" });
		g = await db.groupEvent.findUniqueOrThrow({ where: { id: eventId } });
		expect(g.calendarEventId).toBeNull();
		expect(g.deletedAt).toBeNull();
	});

	it("take it off the calendar: the calendar event goes, the group event stays", async () => {
		const { calendarEventId } = await _putGroupEventOnCalendar(admin, {
			eventId,
			calendarId: "seed-calendar-ministries",
		});
		await _takeGroupEventOffCalendar(admin, { eventId });
		const cal = await db.event.findUniqueOrThrow({
			where: { id: calendarEventId },
		});
		expect(cal.deletedAt).not.toBeNull();
		const g = await db.groupEvent.findUniqueOrThrow({ where: { id: eventId } });
		expect(g.calendarEventId).toBeNull();
	});
});

describe("registration and check-in", () => {
	it("a registration copies the details, stays in step, and ties to the calendar event later", async () => {
		await expect(
			_newRegistrationForGroupEvent(pat, { eventId }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const { registrationId } = await _newRegistrationForGroupEvent(admin, {
			eventId,
		});
		let r = await db.registration.findUniqueOrThrow({
			where: { id: registrationId },
		});
		expect(r.name).toBe("Contend Men's Breakfast");
		expect(r.publishedAt).toBeNull(); // a draft
		expect(r.groupEventId).toBe(eventId);
		// Same one again.
		expect(
			(await _newRegistrationForGroupEvent(admin, { eventId })).registrationId,
		).toBe(registrationId);
		await _saveGroupEvent(pat, form({ id: eventId, date: "2027-01-30" }));
		const g = await db.groupEvent.findUniqueOrThrow({ where: { id: eventId } });
		r = await db.registration.findUniqueOrThrow({
			where: { id: registrationId },
		});
		expect(r.startsAt?.getTime()).toBe(g.startsAt.getTime());
		const { calendarEventId } = await _putGroupEventOnCalendar(admin, {
			eventId,
			calendarId: "seed-calendar-ministries",
		});
		r = await db.registration.findUniqueOrThrow({
			where: { id: registrationId },
		});
		expect(r.eventId).toBe(calendarEventId);
		const c = await getGroupEventConnections(admin, eventId);
		expect(c?.registration?.id).toBe(registrationId);
		expect(c?.calendar?.id).toBe(calendarEventId);
	});

	it("a check-in gets the group event's date, moves with it, then follows the calendar", async () => {
		await expect(
			_newCheckinForGroupEvent(pat, { eventId }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const { checkinEventId } = await _newCheckinForGroupEvent(admin, {
			eventId,
		});
		const g = await db.groupEvent.findUniqueOrThrow({ where: { id: eventId } });
		let sessions = await db.checkinSession.findMany({
			where: { checkinEventId },
		});
		expect(sessions.map((s) => s.startsAt.getTime())).toEqual([
			g.startsAt.getTime(),
		]);
		await _saveGroupEvent(
			pat,
			form({ id: eventId, start: "09:00", end: "10:00" }),
		);
		const moved = await db.groupEvent.findUniqueOrThrow({
			where: { id: eventId },
		});
		sessions = await db.checkinSession.findMany({ where: { checkinEventId } });
		expect(sessions.map((s) => s.startsAt.getTime())).toEqual([
			moved.startsAt.getTime(),
		]);
		expect(
			(
				await db.checkinEvent.findUniqueOrThrow({
					where: { id: checkinEventId },
				})
			).defaultTime,
		).toBe("09:00");
		const { calendarEventId } = await _putGroupEventOnCalendar(admin, {
			eventId,
			calendarId: "seed-calendar-ministries",
		});
		const c = await db.checkinEvent.findUniqueOrThrow({
			where: { id: checkinEventId },
		});
		expect(c.calendarEventId).toBe(calendarEventId);
		sessions = await db.checkinSession.findMany({ where: { checkinEventId } });
		expect(sessions[0].eventId).toBe(calendarEventId);
	});

	it("deleting the group event takes it off the calendar; the registration carries on", async () => {
		const { calendarEventId } = await _putGroupEventOnCalendar(admin, {
			eventId,
			calendarId: "seed-calendar-ministries",
		});
		const { registrationId } = await _newRegistrationForGroupEvent(admin, {
			eventId,
		});
		await _deleteGroupEvent(pat, { eventId });
		const cal = await db.event.findUniqueOrThrow({
			where: { id: calendarEventId },
		});
		expect(cal.deletedAt).not.toBeNull();
		const r = await db.registration.findUniqueOrThrow({
			where: { id: registrationId },
		});
		expect(r.deletedAt).toBeNull();
		expect(r.eventId).toBeNull();
		expect(r.groupEventId).toBeNull();
		expect(r.name).toBe("Contend Men's Breakfast");
	});
});

describe("sharing", () => {
	it("people outside a Link only / Public group can see and answer; a Private group's can't", async () => {
		const seen = await getGroupEvent(member, eventId);
		expect(seen?.outsider).toBe(true);
		expect(seen?.people).toEqual([]);
		expect(seen?.mine.map((m) => m.personId)).toContain("seed-person-member");
		await _rsvpGroupEvent(member, {
			eventId,
			personId: "seed-person-member",
			response: "yes",
			guests: 1,
		});
		// The leader sees them under "Who's coming", marked invited.
		const lead = await getGroupEvent(pat, eventId);
		expect(lead?.outsiders.map((o) => o.personId)).toEqual([
			"seed-person-member",
		]);
		expect(lead?.outsiders[0].guests).toBe(1);

		await db.group.update({
			where: { id: groupId },
			data: { visibility: "private" },
		});
		expect(await getGroupEvent(member, eventId)).toBeNull();
		await expect(
			_rsvpGroupEvent(member, {
				eventId,
				personId: "seed-person-member",
				response: "no",
				guests: 0,
			}),
		).rejects.toBeInstanceOf(ConflictError);
		expect(await getPublicGroupEvent(eventId)).toBeNull();
	});

	it("guests answer with their name and email; the place only shows once they say yes", async () => {
		const pub = await getPublicGroupEvent(eventId);
		expect(pub?.name).toBe("Contend Men's Breakfast");
		expect(pub).not.toHaveProperty("location");
		const guest = {
			firstName: "Gary",
			lastName: "Guest",
			email: "gary@example.test",
			adult: true,
		};
		const r = await _guestRsvpGroupEvent({
			eventId,
			guest,
			response: "yes",
			guests: "2",
		});
		expect(r.location).toBe("Fellowship Hall");
		const no = await _guestRsvpGroupEvent({
			eventId,
			guest,
			response: "no",
			guests: "0",
		});
		expect(no.location).toBeNull();
		const rsvps = await db.groupEventRsvp.findMany({ where: { eventId } });
		expect(rsvps).toHaveLength(1); // same guest record reused
		expect(rsvps[0].response).toBe("no");
		const p = await db.person.findUniqueOrThrow({
			where: { id: rsvps[0].personId },
		});
		expect(p.createdVia).toBe("guest");

		await db.group.update({
			where: { id: groupId },
			data: { visibility: "private" },
		});
		await expect(
			_guestRsvpGroupEvent({ eventId, guest, response: "yes", guests: "0" }),
		).rejects.toBeInstanceOf(NotFoundError);
	});
});
