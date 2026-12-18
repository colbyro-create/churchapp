// What a registration shows (docs/07 § 79). A registration has its own name
// and details and can stand alone. Connected to a calendar event, the
// event's dates, place, picture and approval are used; its own name,
// description and picture win when set.

import type { Prisma } from "@prisma/client";

/** Live registrations: not deleted, and their event (if any) not deleted. */
export const liveRegistration = {
	deletedAt: null,
	OR: [{ eventId: null }, { event: { deletedAt: null } }],
} satisfies Prisma.RegistrationWhereInput;

/** The registration's own fields that `regInfo` reads. */
export const ownSelect = {
	eventId: true,
	name: true,
	description: true,
	startsAt: true,
	endsAt: true,
	allDay: true,
	location: true,
	publishedAt: true,
	imageKey: true,
} as const;

/** The event fields that `regInfo` reads. */
export const infoEventSelect = {
	id: true,
	name: true,
	startsAt: true,
	endsAt: true,
	allDay: true,
	location: true,
	description: true,
	approvalStatus: true,
	imageKey: true,
	calendar: { select: { name: true, color: true } },
} as const;

export type RegOwn = {
	name: string | null;
	description?: string | null;
	startsAt: Date | null;
	endsAt?: Date | null;
	allDay: boolean;
	location?: string | null;
	/** Null = a draft (docs/07 § 97). Left out = treated as published. */
	publishedAt?: Date | null;
	/** Its own picture; wins over the event's (docs/07 § 97). */
	imageKey?: string | null;
};

export type RegEvent = {
	id: string;
	name: string;
	startsAt: Date;
	endsAt?: Date | null;
	allDay: boolean;
	location?: string | null;
	description?: string | null;
	approvalStatus?: string;
	imageKey?: string | null;
	calendar?: { name?: string; color?: string } | null;
};

export type RegInfo = {
	name: string;
	description: string | null;
	/** Null: a registration on its own with no date. */
	startsAt: Date | null;
	endsAt: Date | null;
	allDay: boolean;
	location: string | null;
	imageKey: string | null;
	/** Event approved (always true without an event). */
	approved: boolean;
	/** Not published yet: leaders only, no sign-ups (docs/07 § 97). */
	draft: boolean;
	eventId: string | null;
	calendarName: string | null;
	color: string | null;
};

export const UNNAMED = "Registration";

export function regInfo(r: RegOwn & { event: RegEvent | null }): RegInfo {
	const e = r.event;
	if (!e) {
		return {
			name: r.name?.trim() || UNNAMED,
			description: r.description ?? null,
			startsAt: r.startsAt,
			endsAt: r.endsAt ?? null,
			allDay: r.allDay,
			location: r.location ?? null,
			imageKey: r.imageKey ?? null,
			approved: true,
			draft: r.publishedAt === null,
			eventId: null,
			calendarName: null,
			color: null,
		};
	}
	return {
		name: r.name?.trim() || e.name,
		description: r.description?.trim()
			? r.description
			: (e.description ?? null),
		startsAt: e.startsAt,
		endsAt: e.endsAt ?? null,
		allDay: e.allDay,
		location: r.location?.trim() ? r.location : (e.location ?? null),
		imageKey: r.imageKey ?? e.imageKey ?? null,
		approved: (e.approvalStatus ?? "approved") === "approved",
		draft: r.publishedAt === null,
		eventId: e.id,
		calendarName: e.calendar?.name ?? null,
		color: e.calendar?.color ?? null,
	};
}

/** For sorting: soonest first, undated last. */
export function sortKey(i: { startsAt: Date | null }): number {
	return i.startsAt ? i.startsAt.getTime() : Number.MAX_SAFE_INTEGER;
}

/**
 * Private / Link only / Public for a registration (docs/07 § 108), from
 * the two fields it already has: a draft (never published) is Private; a
 * published one is Public when listed in the members app, else Link only.
 */
export type RegVisibility = "private" | "link" | "public";
export function regVisibility(r: {
	publishedAt: Date | null;
	showInApp: boolean;
}): RegVisibility {
	if (r.publishedAt === null) return "private";
	return r.showInApp ? "public" : "link";
}
