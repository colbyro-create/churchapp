// Public reads (docs/07 § 32) — no sign-in. An event is public only when:
//   • it isn't deleted, is approved, and isn't marked "hide from public";
//   • its calendar is public and active (old services with no calendar
//     follow the Services calendar).
// Only event basics leave: name, time, place, description, calendar name.
// Never who added it, rooms, sign-up lists or anything about people.

import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { SERVICES_CALENDAR_ID } from "@/modules/calendar/constants";

export async function publicEventWhere(): Promise<Prisma.EventWhereInput> {
	const services = await db.calendar.findUnique({
		where: { id: SERVICES_CALENDAR_ID },
		select: { isPublic: true, isActive: true },
	});
	return {
		deletedAt: null,
		approvalStatus: "approved",
		hideFromPublic: false,
		OR: [
			{ calendar: { isPublic: true, isActive: true } },
			...(services?.isPublic && services.isActive
				? [{ calendarId: null }]
				: []),
		],
	};
}

const publicSelect = {
	id: true,
	name: true,
	startsAt: true,
	endsAt: true,
	allDay: true,
	location: true,
	description: true,
	updatedAt: true,
	calendarId: true,
	imageKey: true,
	featured: true,
	recurrenceParentId: true,
	calendar: { select: { name: true, color: true } },
	registration: {
		select: {
			id: true,
			deletedAt: true,
			publishedAt: true,
			isClosed: true,
			opensAt: true,
			closesAt: true,
		},
	},
} as const;

export type PublicEvent = {
	id: string;
	name: string;
	startsAt: Date;
	endsAt: Date | null;
	allDay: boolean;
	location: string | null;
	description: string | null;
	updatedAt: Date;
	calendarName: string;
	color: string;
	/** Event graphic object key (docs/07 § 36); sign it before showing. */
	imageKey: string | null;
	/** Sign-up page (members sign in to use it), when sign-ups are on. */
	registrationId: string | null;
	/** Ticked "Featured event" — members Home (docs/07 § 85). */
	featured: boolean;
	/** First date of a repeating event (itself when it's the first). */
	seriesId: string;
};

type Row = Prisma.EventGetPayload<{ select: typeof publicSelect }>;

const SERVICES_LOOK = { name: "Services", color: "#0197B2" };

function toPublic(r: Row): PublicEvent {
	const cal = r.calendar ?? SERVICES_LOOK;
	return {
		id: r.id,
		name: r.name,
		startsAt: r.startsAt,
		endsAt: r.endsAt,
		allDay: r.allDay,
		location: r.location,
		description: r.description,
		updatedAt: r.updatedAt,
		calendarName: cal.name,
		color: cal.color,
		imageKey: r.imageKey,
		// Drafts (docs/07 § 97) aren't shown to anyone outside the leader app.
		registrationId:
			r.registration && !r.registration.deletedAt && r.registration.publishedAt
				? r.registration.id
				: null,
		featured: r.featured,
		seriesId: r.recurrenceParentId ?? r.id,
	};
}

export async function getPublicEvent(id: string): Promise<PublicEvent | null> {
	const row = await db.event.findFirst({
		where: { AND: [{ id }, await publicEventWhere()] },
		select: publicSelect,
	});
	return row ? toPublic(row) : null;
}

/** Public events overlapping [from, to), optionally one calendar. */
export async function listPublicEvents(
	from: Date,
	to: Date,
	opts: { calendarId?: string; take?: number; featured?: boolean } = {},
): Promise<PublicEvent[]> {
	const cal = opts.calendarId;
	const rows = await db.event.findMany({
		where: {
			AND: [
				await publicEventWhere(),
				{ startsAt: { lt: to } },
				{
					OR: [
						{ endsAt: { gt: from } },
						{ endsAt: null, startsAt: { gte: from } },
					],
				},
				cal
					? cal === SERVICES_CALENDAR_ID
						? { OR: [{ calendarId: cal }, { calendarId: null }] }
						: { calendarId: cal }
					: {},
				opts.featured ? { featured: true } : {},
			],
		},
		orderBy: [{ startsAt: "asc" }, { name: "asc" }],
		take: opts.take ?? 1000,
		select: publicSelect,
	});
	return rows.map(toPublic);
}

export type PublicCalendar = { id: string; name: string; color: string };

export async function listPublicCalendars(): Promise<PublicCalendar[]> {
	return db.calendar.findMany({
		where: { isPublic: true, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true, color: true },
	});
}

/**
 * Why an event isn't public — shown to leaders on the Share page.
 * Null when it is public.
 */
export async function whyNotPublic(id: string): Promise<string | null> {
	const e = await db.event.findFirst({
		where: { id, deletedAt: null },
		select: {
			approvalStatus: true,
			hideFromPublic: true,
			calendarId: true,
			calendar: { select: { name: true, isPublic: true, isActive: true } },
		},
	});
	if (!e) return "This event no longer exists.";
	if (e.approvalStatus !== "approved")
		return "It isn't approved yet. It goes public once it's approved.";
	if (e.hideFromPublic)
		return "It's set to “Hide from the public page”. Edit the event to change that.";
	const cal =
		e.calendar ??
		(await db.calendar.findUnique({
			where: { id: SERVICES_CALENDAR_ID },
			select: { name: true, isPublic: true, isActive: true },
		}));
	if (!cal?.isPublic)
		return `The “${cal?.name ?? "Services"}” calendar is private. An admin or staff member can make it public in Calendar → Calendars.`;
	if (!cal.isActive) return `The “${cal.name}” calendar is archived.`;
	return null;
}
