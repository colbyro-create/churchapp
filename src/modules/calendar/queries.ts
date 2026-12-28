// Calendar reads (docs/07 § 27). Page access needs calendar.view.

import "server-only";
import type { Visibility } from "@prisma/client";
import { cache } from "react";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { SERVICES_CALENDAR_ID } from "./constants";

/**
 * One location: the default campus supplies the time zone. Cached per
 * request — many pages and helpers ask for it.
 */
export const getChurchPlace = cache(async function getChurchPlace(): Promise<{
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
});

export type CalendarRow = {
	id: string;
	name: string;
	color: string;
	isActive: boolean;
	requiresApproval: boolean;
	isPublic: boolean;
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
			requiresApproval: true,
			isPublic: true,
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
	/** Waiting for approval (docs/07 § 30). */
	pending: boolean;
	/** Takes sign-ups (docs/07 § 31). */
	signups: boolean;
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
	approvalStatus: true,
	registration: { select: { deletedAt: true } },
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
	approvalStatus: "pending" | "approved" | "rejected";
	registration: { deletedAt: Date | null } | null;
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
		pending: e.approvalStatus === "pending",
		signups: Boolean(e.registration && !e.registration.deletedAt),
	};
}

/** Events overlapping [from, to). */
export async function listEventsInRange(
	user: AppUser,
	from: Date,
	to: Date,
	/** approvedOnly: leave out pending events; notPrivate: leave out
	 *  Private (leaders-only) events — both for share images. */
	opts: {
		calendarIds?: string[];
		approvedOnly?: boolean;
		notPrivate?: boolean;
	} = {},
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
			// Turned-down events leave the calendar.
			approvalStatus: opts.approvedOnly ? "approved" : { not: "rejected" },
			...(opts.notPrivate ? { visibility: { not: "private" as const } } : {}),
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
	approvalStatus: "pending" | "approved" | "rejected";
	approvalNote: string | null;
	/** Kept off the public page/feed (docs/07 § 32). */
	hideFromPublic: boolean;
	/** Private / Link only / Public (docs/07 § 108). */
	visibility: Visibility;
	/** In "Featured" on the members app Home (docs/07 § 85). */
	featured: boolean;
	/** Event graphic object key (docs/07 § 36). */
	imageKey: string | null;
	/** Who approved / turned it down. */
	decidedBy: string | null;
	calendarRequiresApproval: boolean;
	resources: { id: string; name: string; kind: "room" | "equipment" }[];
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
			approvalNote: true,
			hideFromPublic: true,
			visibility: true,
			featured: true,
			imageKey: true,
			approvedBy: { select: { firstName: true, lastName: true } },
			calendar: { select: { name: true, color: true, requiresApproval: true } },
			resources: {
				select: { resource: { select: { id: true, name: true, kind: true } } },
				orderBy: { resource: { name: "asc" } },
			},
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
		approvalStatus: e.approvalStatus,
		approvalNote: e.approvalNote,
		hideFromPublic: e.hideFromPublic,
		visibility: e.visibility,
		featured: e.featured,
		imageKey: e.imageKey,
		decidedBy: e.approvedBy
			? `${e.approvedBy.firstName} ${e.approvedBy.lastName}`.trim()
			: null,
		calendarRequiresApproval: e.calendar?.requiresApproval ?? false,
		resources: e.resources.map((r) => r.resource),
	};
}

// ─── Approvals (docs/07 § 30) ──────────────────────────────────────────────

export type PendingRow = {
	/** First upcoming pending date (what the approver opens). */
	id: string;
	name: string;
	startsAt: Date;
	endsAt: Date | null;
	allDay: boolean;
	calendarName: string;
	color: string;
	requestedBy: string;
	/** Pending dates in the series (1 for a one-off). */
	count: number;
	rooms: string[];
};

/** Upcoming pending events, one row per series. */
export async function listPendingApprovals(
	user: AppUser,
	now = new Date(),
): Promise<PendingRow[]> {
	requirePermission(user, "event.approve");
	const rows = await db.event.findMany({
		where: {
			deletedAt: null,
			approvalStatus: "pending",
			startsAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
		},
		orderBy: { startsAt: "asc" },
		take: 1000,
		select: {
			id: true,
			name: true,
			startsAt: true,
			endsAt: true,
			allDay: true,
			recurrenceRule: true,
			recurrenceParentId: true,
			calendar: { select: { name: true, color: true } },
			createdBy: { select: { firstName: true, lastName: true } },
			resources: { select: { resource: { select: { name: true } } } },
		},
	});
	const groups = new Map<string, PendingRow>();
	for (const r of rows) {
		const key = r.recurrenceParentId ?? r.id;
		const g = groups.get(key);
		if (g) {
			g.count++;
			continue;
		}
		groups.set(key, {
			id: r.id,
			name: r.name,
			startsAt: r.startsAt,
			endsAt: r.endsAt,
			allDay: r.allDay,
			calendarName: r.calendar?.name ?? "Services",
			color: r.calendar?.color ?? FALLBACK.color,
			requestedBy: `${r.createdBy.firstName} ${r.createdBy.lastName}`.trim(),
			count: 1,
			rooms: r.resources.map((x) => x.resource.name).sort(),
		});
	}
	return [...groups.values()];
}

/** Badge number for approvers; 0 for everyone else. */
export async function countPendingApprovals(user: AppUser): Promise<number> {
	if (!can(user, "event.approve")) return 0;
	return (await listPendingApprovals(user)).length;
}
