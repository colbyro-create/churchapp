// Calendar reads (docs/07 § 27). Page access needs calendar.view.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { SERVICES_CALENDAR_ID } from "./constants";

/** One location: the default campus supplies the time zone. */
export async function getChurchPlace(): Promise<{
	campusId: string;
	timezone: string;
}> {
	const campus =
		(await db.campus.findFirst({
			where: { isActive: true },
			orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
			select: { id: true, timezone: true },
		})) ?? null;
	if (!campus) throw new Error("No active campus is set up.");
	return { campusId: campus.id, timezone: campus.timezone };
}

export type CalendarRow = {
	id: string;
	name: string;
	color: string;
	isActive: boolean;
	eventCount: number;
};

export async function listCalendars(
	user: AppUser,
	opts: { includeArchived?: boolean } = {},
): Promise<CalendarRow[]> {
	requirePermission(user, "calendar.view");
	const rows = await db.calendar.findMany({
		where: opts.includeArchived ? {} : { isActive: true },
		orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			color: true,
			isActive: true,
			_count: { select: { events: { where: { deletedAt: null } } } },
		},
	});
	return rows.map(({ _count, ...c }) => ({ ...c, eventCount: _count.events }));
}

export type CalendarEvent = {
	id: string;
	name: string;
	startsAt: Date;
	endsAt: Date | null;
	allDay: boolean;
	location: string | null;
	calendarName: string;
	color: string;
	/** Set for services: they open on the service page. */
	servicePlanId: string | null;
	repeats: boolean;
};

const FALLBACK = { name: "Services", color: "#0197B2" };

const eventSelect = {
	id: true,
	name: true,
	startsAt: true,
	endsAt: true,
	allDay: true,
	location: true,
	calendar: { select: { name: true, color: true } },
	servicePlan: { select: { id: true, deletedAt: true } },
	recurrenceRule: true,
	recurrenceParentId: true,
} as const;

type Raw = {
	id: string;
	name: string;
	startsAt: Date;
	endsAt: Date | null;
	allDay: boolean;
	location: string | null;
	calendar: { name: string; color: string } | null;
	servicePlan: { id: string; deletedAt: Date | null } | null;
	recurrenceRule: string | null;
	recurrenceParentId: string | null;
};

async function servicesLook() {
	const c = await db.calendar.findFirst({
		where: { OR: [{ id: SERVICES_CALENDAR_ID }, { name: "Services" }] },
		select: { name: true, color: true },
	});
	return c ?? FALLBACK;
}

function toEvent(
	e: Raw,
	services: { name: string; color: string },
): CalendarEvent {
	const cal = e.calendar ?? services;
	return {
		id: e.id,
		name: e.name,
		startsAt: e.startsAt,
		endsAt: e.endsAt,
		allDay: e.allDay,
		location: e.location,
		calendarName: cal.name,
		color: cal.color,
		servicePlanId:
			e.servicePlan && !e.servicePlan.deletedAt ? e.servicePlan.id : null,
		repeats: Boolean(e.recurrenceRule || e.recurrenceParentId),
	};
}

/** Events overlapping [from, to). */
export async function listEventsInRange(
	user: AppUser,
	from: Date,
	to: Date,
	opts: { calendarIds?: string[] } = {},
): Promise<CalendarEvent[]> {
	requirePermission(user, "calendar.view");
	const ids = opts.calendarIds;
	// Old services have no calendar; they belong to "Services".
	const calendarFilter = ids
		? {
				OR: [
					{ calendarId: { in: ids } },
					...(ids.includes(SERVICES_CALENDAR_ID) ? [{ calendarId: null }] : []),
				],
			}
		: {};
	const rows = await db.event.findMany({
		where: {
			deletedAt: null,
			startsAt: { lt: to },
			AND: [
				{
					OR: [
						{ endsAt: { gt: from } },
						{ endsAt: null, startsAt: { gte: from } },
					],
				},
				calendarFilter,
				// Hide archived calendars' events.
				{ OR: [{ calendarId: null }, { calendar: { isActive: true } }] },
			],
		},
		orderBy: [{ allDay: "desc" }, { startsAt: "asc" }, { name: "asc" }],
		take: 2000,
		select: eventSelect,
	});
	const services = await servicesLook();
	return rows.map((r) => toEvent(r, services));
}

export type EventDetail = CalendarEvent & {
	description: string | null;
	calendarId: string | null;
	createdBy: string;
	/** Set when this is part of a repeating series. */
	seriesId: string | null;
	/** The series' rule (RRULE subset), from its first occurrence. */
	seriesRule: string | null;
};

export async function getEvent(
	user: AppUser,
	id: string,
): Promise<EventDetail | null> {
	requirePermission(user, "calendar.view");
	const e = await db.event.findFirst({
		where: { id, deletedAt: null },
		select: {
			...eventSelect,
			description: true,
			calendarId: true,
			recurrenceRule: true,
			recurrenceParentId: true,
			recurrenceParent: { select: { recurrenceRule: true } },
			createdBy: { select: { firstName: true, lastName: true } },
		},
	});
	if (!e) return null;
	const services = await servicesLook();
	return {
		...toEvent(e, services),
		description: e.description,
		calendarId: e.calendarId,
		createdBy: `${e.createdBy.firstName} ${e.createdBy.lastName}`.trim(),
		seriesId: e.recurrenceParentId ?? (e.recurrenceRule ? e.id : null),
		seriesRule: e.recurrenceParent?.recurrenceRule ?? e.recurrenceRule,
	};
}
