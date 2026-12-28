// Calendar against a real database: who can add/edit/delete events and
// calendars, all-day storage, services showing on the calendar.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createService } from "@/modules/service-planning/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_createCalendar,
	_createEvent,
	_deleteEvent,
	_moveEvent,
	_setCalendarActive,
	_updateCalendar,
	_updateEvent,
} from "../actions";
import { startOfDay } from "../grid";
import { getEvent, listCalendars, listEventsInRange } from "../queries";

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
const planner: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "planner",
	personId: "seed-person-planner",
};
const leaderEdit: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: null,
	grants: { calendar: "edit" },
};
const leaderView: AppUser = {
	...base,
	id: "seed-user-member",
	role: "leader",
	personId: null,
	grants: { calendar: "view" },
};
const volunteer: AppUser = {
	...base,
	id: "seed-user-member",
	role: "volunteer",
	personId: null,
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const tz = "America/Chicago";
const form = {
	name: "Men's Breakfast",
	calendarId: "seed-calendar-church",
	allDay: false,
	startDate: "2027-01-16",
	startTime: "09:00",
	endTime: "10:30",
};
const jan = [
	startOfDay("2027-01-01", tz),
	startOfDay("2027-02-01", tz),
] as const;

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("events", () => {
	it("creates a timed event in church time and audits it", async () => {
		const { id } = await _createEvent(leaderEdit, form);
		const e = await db.event.findUniqueOrThrow({ where: { id } });
		expect(e.startsAt.toISOString()).toBe("2027-01-16T15:00:00.000Z");
		expect(e.endsAt?.toISOString()).toBe("2027-01-16T16:30:00.000Z");
		expect(e.calendarId).toBe("seed-calendar-church");
		expect(
			await db.auditLog.count({
				where: { action: "event.created", entityId: id },
			}),
		).toBe(1);
	});

	it("stores all-day events as local midnights and lists overlaps", async () => {
		const { id } = await _createEvent(admin, {
			...form,
			name: "Fasting",
			allDay: true,
			startDate: "2027-01-03",
			endDate: "2027-01-24",
		});
		const e = await db.event.findUniqueOrThrow({ where: { id } });
		expect(e.allDay).toBe(true);
		expect(e.endsAt?.toISOString()).toBe("2027-01-25T06:00:00.000Z");
		// A window in the middle still finds it.
		const mid = await listEventsInRange(
			admin,
			startOfDay("2027-01-10", tz),
			startOfDay("2027-01-11", tz),
		);
		expect(mid.map((x) => x.name)).toContain("Fasting");
	});

	it("rejects an end before the start", async () => {
		await expect(
			_createEvent(admin, { ...form, endTime: "08:00" }),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("enforces who can add, edit and delete", async () => {
		await expect(_createEvent(leaderView, form)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_createEvent(volunteer, form)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_createEvent(member, form)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		const { id } = await _createEvent(planner, form);
		await _updateEvent(leaderEdit, { ...form, id, name: "Renamed" });
		expect((await db.event.findUniqueOrThrow({ where: { id } })).name).toBe(
			"Renamed",
		);
		await expect(_deleteEvent(planner, { id })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_deleteEvent(leaderEdit, { id })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await _deleteEvent(admin, { id });
		expect(await getEvent(admin, id)).toBeNull();
	});

	it("reading needs calendar.view", async () => {
		// The seed's sample service sits on "next Sunday", which can land in
		// this January window depending on today's date; move it away.
		await db.event.update({
			where: { id: "seed-event-sunday" },
			data: { startsAt: new Date("2031-01-05T16:00:00Z") },
		});
		await expect(listEventsInRange(member, ...jan)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(listEventsInRange(volunteer, ...jan)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		expect(await listEventsInRange(leaderView, ...jan)).toEqual([]);
	});

	it("can't move an event onto an archived calendar", async () => {
		await _setCalendarActive(admin, {
			id: "seed-calendar-ministries",
			isActive: false,
		});
		await expect(
			_createEvent(admin, { ...form, calendarId: "seed-calendar-ministries" }),
		).rejects.toBeInstanceOf(ValidationError);
	});
});

describe("services on the calendar", () => {
	it("new services join the Services calendar and can't be edited here", async () => {
		const { planId } = await _createService(admin, {
			name: "Sunday AM",
			campusId: "seed-campus-main",
			startsAt: "2027-01-10T10:00",
		});
		const plan = await db.servicePlan.findUniqueOrThrow({
			where: { id: planId },
			include: { event: true },
		});
		expect(plan.event.calendarId).toBe("seed-calendar-services");
		const rows = await listEventsInRange(admin, ...jan, {
			calendarIds: ["seed-calendar-services"],
		});
		expect(rows.find((r) => r.id === plan.eventId)?.servicePlanId).toBe(planId);
		await expect(
			_updateEvent(admin, { ...form, id: plan.eventId }),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_deleteEvent(admin, { id: plan.eventId }),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("older services with no calendar show as Services", async () => {
		const rows = await listEventsInRange(
			admin,
			new Date("2020-01-01"),
			new Date("2100-01-01"),
			{
				calendarIds: ["seed-calendar-services"],
			},
		);
		const seeded = rows.find((r) => r.id === "seed-event-sunday");
		expect(seeded?.calendarName).toBe("Services");
	});
});

describe("calendars", () => {
	it("only managers add, rename and archive calendars", async () => {
		await expect(
			_createCalendar(planner, { name: "Youth", color: "#8a5a9e" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_createCalendar(leaderEdit, { name: "Youth", color: "#8a5a9e" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const manager: AppUser = { ...leaderEdit, grants: { calendar: "manage" } };
		const { id } = await _createCalendar(manager, {
			name: "Youth",
			color: "#8a5a9e",
		});
		expect((await db.calendar.findUniqueOrThrow({ where: { id } })).color).toBe(
			"#8A5A9E",
		);
		await expect(
			_createCalendar(admin, { name: "youth", color: "#111111" }),
		).rejects.toBeInstanceOf(ConflictError);
		await _updateCalendar(admin, { id, name: "Students", color: "#111111" });
		await _setCalendarActive(admin, { id, isActive: false });
		expect((await listCalendars(admin)).map((c) => c.name)).not.toContain(
			"Students",
		);
		expect(
			(await listCalendars(admin, { includeArchived: true })).map(
				(c) => c.name,
			),
		).toContain("Students");
		expect(
			await db.auditLog.count({
				where: { entityType: "Calendar", entityId: id },
			}),
		).toBe(3);
	});
});

describe("repeating events", () => {
	const weekly = {
		...form,
		name: "Prayer",
		startDate: "2027-01-06",
		startTime: "18:00",
		endTime: "19:00",
		repeat: "weekly",
		ends: "count",
		count: 5,
	};
	const rows = (name?: string) =>
		db.event.findMany({
			where: {
				deletedAt: null,
				...(name ? { name } : {}),
				calendarId: "seed-calendar-church",
			},
			orderBy: { startsAt: "asc" },
		});

	it("saves one row per occurrence, linked to the first", async () => {
		const { id } = await _createEvent(admin, weekly);
		const all = await rows("Prayer");
		expect(all).toHaveLength(5);
		expect(all[0].id).toBe(id);
		expect(all[0].recurrenceRule).toBe("FREQ=WEEKLY;BYDAY=WE;COUNT=5");
		expect(all.slice(1).every((r) => r.recurrenceParentId === id)).toBe(true);
		const detail = await getEvent(admin, all[2].id);
		expect(detail?.seriesId).toBe(id);
		expect(detail?.seriesRule).toBe("FREQ=WEEKLY;BYDAY=WE;COUNT=5");
	});

	it("edits just one occurrence", async () => {
		await _createEvent(admin, weekly);
		const all = await rows("Prayer");
		await _updateEvent(admin, {
			...weekly,
			id: all[2].id,
			scope: "one",
			name: "Prayer (moved)",
			startDate: "2027-01-21",
		});
		const after = await rows();
		expect(after.filter((r) => r.name === "Prayer")).toHaveLength(4);
		const moved = after.find((r) => r.name === "Prayer (moved)");
		expect(moved?.id).toBe(all[2].id);
		expect(moved?.recurrenceParentId).toBe(all[0].id);
	});

	it("this and following: ends the old series and starts a new one", async () => {
		const { id } = await _createEvent(admin, weekly);
		const all = await rows("Prayer");
		const res = await _updateEvent(admin, {
			...weekly,
			id: all[2].id,
			scope: "following",
			startDate: "2027-01-20",
			startTime: "19:00",
			endTime: "20:00",
			count: 3,
		});
		const after = await rows("Prayer");
		expect(after).toHaveLength(5); // 2 old + 3 new
		expect(after.slice(0, 2).map((r) => r.id)).toEqual([id, all[1].id]);
		expect(
			(await db.event.findUniqueOrThrow({ where: { id } })).recurrenceRule,
		).toBe("FREQ=WEEKLY;BYDAY=WE;UNTIL=20270119");
		expect(after[2].id).toBe(res.id);
		expect(after[2].startsAt.toISOString()).toBe("2027-01-21T01:00:00.000Z"); // 7 PM CST
	});

	it("all: rebuilds the whole series from its first day", async () => {
		await _createEvent(admin, weekly);
		const all = await rows("Prayer");
		await _updateEvent(admin, {
			...weekly,
			id: all[3].id,
			scope: "all",
			startDate: "2027-01-27",
			name: "Prayer night",
		});
		const after = await rows();
		expect(after.filter((r) => r.name === "Prayer")).toHaveLength(0);
		const renamed = after.filter((r) => r.name === "Prayer night");
		expect(renamed).toHaveLength(5);
		expect(renamed[0].startsAt.toISOString()).toBe("2027-01-07T00:00:00.000Z"); // Jan 6, 6 PM CST
	});

	it("deletes one, following or all", async () => {
		await _createEvent(admin, weekly);
		let all = await rows("Prayer");
		expect(
			(await _deleteEvent(admin, { id: all[4].id, scope: "one" })).count,
		).toBe(1);
		all = await rows("Prayer");
		expect(
			(await _deleteEvent(admin, { id: all[2].id, scope: "following" })).count,
		).toBe(2);
		expect(await rows("Prayer")).toHaveLength(2);
		expect(
			(await _deleteEvent(admin, { id: all[1].id, scope: "all" })).count,
		).toBe(2);
		expect(await rows("Prayer")).toHaveLength(0);
	});

	it("drag-moves one occurrence and keeps its length", async () => {
		await _createEvent(admin, weekly);
		const all = await rows("Prayer");
		await _moveEvent(leaderEdit, {
			id: all[1].id,
			date: "2027-01-14",
			time: "07:30",
		});
		const moved = await db.event.findUniqueOrThrow({
			where: { id: all[1].id },
		});
		expect(moved.startsAt.toISOString()).toBe("2027-01-14T13:30:00.000Z");
		expect(moved.endsAt?.toISOString()).toBe("2027-01-14T14:30:00.000Z");
		await expect(
			_moveEvent(leaderView, { id: all[1].id, date: "2027-01-15" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		expect(await db.auditLog.count({ where: { action: "event.moved" } })).toBe(
			1,
		);
	});

	it("drag-moves an all-day event by days", async () => {
		const { id } = await _createEvent(admin, {
			...form,
			allDay: true,
			startDate: "2027-01-03",
			endDate: "2027-01-05",
		});
		await _moveEvent(admin, { id, date: "2027-01-10" });
		const e = await db.event.findUniqueOrThrow({ where: { id } });
		expect(e.startsAt.toISOString()).toBe("2027-01-10T06:00:00.000Z");
		expect(e.endsAt?.toISOString()).toBe("2027-01-13T06:00:00.000Z");
	});
});
