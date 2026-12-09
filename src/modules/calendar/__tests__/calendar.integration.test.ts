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
