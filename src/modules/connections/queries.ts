// Connections (docs/07 § 79): what a calendar event, registration, service
// plan or check-in is tied to, and what it could be tied to. Each part is
// shown only to people who may see that kind of thing.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { dayOf } from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { regInfo } from "@/modules/registrations/info";

export type Linked = { id: string; name: string; href: string; note?: string };
export type Choice = { id: string; label: string };

export type Connections = {
	event: Linked | null;
	plan: Linked | null;
	registration: Linked | null;
	checkins: Linked[];
	/** The group event this is for (docs/07 § 112). */
	group?: Linked | null;
};

const groupEventSelect = {
	select: {
		id: true,
		groupId: true,
		name: true,
		startsAt: true,
		deletedAt: true,
		group: { select: { name: true, deletedAt: true } },
	},
} as const;

function groupLink(
	g:
		| {
				id: string;
				groupId: string;
				name: string;
				startsAt: Date;
				deletedAt: Date | null;
				group: { name: string; deletedAt: Date | null };
		  }
		| null
		| undefined,
	timezone: string,
): Linked | null {
	if (!g || g.deletedAt || g.group.deletedAt) return null;
	return {
		id: g.id,
		name: g.name,
		href: `/groups/${g.groupId}/events/${g.id}`,
		note: `${g.group.name} · ${dayLabel(g.startsAt, timezone)}`,
	};
}

function dayLabel(d: Date, timezone: string) {
	return d.toLocaleDateString("en-US", {
		timeZone: timezone,
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

const eventLink = (e: { id: string; name: string }, note?: string) => ({
	id: e.id,
	name: e.name,
	href: `/calendar/events/${e.id}`,
	note,
});

/** Check-ins that follow a calendar event (its series) or a service type. */
async function checkinsFor(
	user: AppUser,
	seriesRoot: string | null,
	serviceTypeId: string | null,
	extraIds: string[] = [],
): Promise<Linked[]> {
	if (!can(user, "attendance.view")) return [];
	const or = [
		...(seriesRoot ? [{ calendarEventId: seriesRoot }] : []),
		...(serviceTypeId ? [{ serviceTypeId }] : []),
		...(extraIds.length ? [{ id: { in: extraIds } }] : []),
	];
	if (!or.length) return [];
	const rows = await db.checkinEvent.findMany({
		where: { archivedAt: null, OR: or },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true, serviceTypeId: true },
	});
	return rows.map((c) => ({
		id: c.id,
		name: c.name,
		href: `/checkins/${c.id}`,
		note:
			serviceTypeId && c.serviceTypeId === serviceTypeId
				? "Every plan of this service type"
				: undefined,
	}));
}

/** A calendar event's connections (also a service plan's: it is one). */
export async function connectionsForEvent(
	user: AppUser,
	eventId: string,
): Promise<(Connections & { seriesRoot: string; isService: boolean }) | null> {
	requirePermission(user, "calendar.view");
	const e = await db.event.findFirst({
		where: { id: eventId, deletedAt: null },
		select: {
			id: true,
			name: true,
			startsAt: true,
			allDay: true,
			recurrenceParentId: true,
			groupEvent: groupEventSelect,
			servicePlan: {
				select: {
					id: true,
					title: true,
					serviceTypeId: true,
					serviceType: { select: { name: true } },
				},
			},
			registration: {
				select: {
					id: true,
					deletedAt: true,
					checkinEventId: true,
					name: true,
					description: true,
					startsAt: true,
					endsAt: true,
					allDay: true,
					location: true,
				},
			},
		},
	});
	if (!e) return null;
	const { timezone } = await getChurchPlace();
	const reg =
		e.registration && !e.registration.deletedAt ? e.registration : null;
	const p = e.servicePlan;
	const seriesRoot = e.recurrenceParentId ?? e.id;
	return {
		seriesRoot,
		isService: Boolean(p),
		group: groupLink(e.groupEvent, timezone),
		// A service's event page opens the plan, so link its calendar day.
		event: p
			? {
					id: e.id,
					name: e.name,
					href: `/calendar?view=day&date=${dayOf(e.startsAt, timezone)}`,
					note: dayLabel(e.startsAt, timezone),
				}
			: eventLink(e, dayLabel(e.startsAt, timezone)),
		plan:
			p && can(user, "serviceplan.read")
				? {
						id: p.id,
						name: p.title,
						href: `/services/${p.id}`,
						note: p.serviceType?.name,
					}
				: null,
		registration:
			reg && can(user, "registration.view")
				? {
						id: reg.id,
						name: regInfo({ ...reg, event: e }).name,
						href: `/registrations/${reg.id}`,
					}
				: null,
		checkins: await checkinsFor(
			user,
			p ? null : seriesRoot,
			p?.serviceTypeId ?? null,
			reg?.checkinEventId ? [reg.checkinEventId] : [],
		),
	};
}

/** A registration's connections. */
export async function connectionsForRegistration(
	user: AppUser,
	registrationId: string,
): Promise<(Connections & { checkinEventId: string | null }) | null> {
	requirePermission(user, "registration.view");
	const r = await db.registration.findFirst({
		where: {
			id: registrationId,
			deletedAt: null,
			OR: [{ eventId: null }, { event: { deletedAt: null } }],
		},
		select: {
			id: true,
			checkinEventId: true,
			checkinEvent: { select: { id: true, name: true, archivedAt: true } },
			groupEvent: groupEventSelect,
			event: {
				select: {
					id: true,
					name: true,
					startsAt: true,
					recurrenceParentId: true,
					servicePlan: {
						select: { id: true, title: true, serviceTypeId: true },
					},
				},
			},
		},
	});
	if (!r) return null;
	const { timezone } = await getChurchPlace();
	const e = r.event;
	const checkins: Linked[] = [];
	if (r.checkinEvent && can(user, "attendance.view")) {
		checkins.push({
			id: r.checkinEvent.id,
			name: r.checkinEvent.name,
			href: `/checkins/${r.checkinEvent.id}`,
			note: "Connected to this registration",
		});
	}
	if (e) {
		const viaEvent = await checkinsFor(
			user,
			e.servicePlan ? null : (e.recurrenceParentId ?? e.id),
			e.servicePlan?.serviceTypeId ?? null,
		);
		for (const c of viaEvent) {
			if (!checkins.some((x) => x.id === c.id)) {
				checkins.push({ ...c, note: c.note ?? "Through the calendar event" });
			}
		}
	}
	return {
		checkinEventId: r.checkinEventId,
		group: groupLink(r.groupEvent, timezone),
		event:
			e && can(user, "calendar.view")
				? eventLink(e, dayLabel(e.startsAt, timezone))
				: null,
		plan:
			e?.servicePlan && can(user, "serviceplan.read")
				? {
						id: e.servicePlan.id,
						name: e.servicePlan.title,
						href: `/services/${e.servicePlan.id}`,
						note: "Through the calendar event",
					}
				: null,
		registration: null,
		checkins,
	};
}

/** A check-in's connections. */
export async function connectionsForCheckin(
	user: AppUser,
	checkinEventId: string,
): Promise<
	| (Connections & {
			registrations: Linked[];
			serviceTypeName: string | null;
			serviceTypeId: string | null;
	  })
	| null
> {
	requirePermission(user, "attendance.view");
	const c = await db.checkinEvent.findUnique({
		where: { id: checkinEventId },
		select: {
			id: true,
			serviceTypeId: true,
			serviceType: { select: { name: true } },
			groupEvent: groupEventSelect,
			calendarEvent: {
				select: {
					id: true,
					name: true,
					startsAt: true,
					deletedAt: true,
					registration: {
						select: { id: true, name: true, deletedAt: true },
					},
				},
			},
			registrations: {
				where: {
					deletedAt: null,
					OR: [{ eventId: null }, { event: { deletedAt: null } }],
				},
				select: {
					id: true,
					name: true,
					event: { select: { name: true } },
				},
			},
		},
	});
	if (!c) return null;
	const { timezone } = await getChurchPlace();
	const e =
		c.calendarEvent && !c.calendarEvent.deletedAt ? c.calendarEvent : null;
	const regs: Linked[] = [];
	if (can(user, "registration.view")) {
		for (const r of c.registrations) {
			regs.push({
				id: r.id,
				name: r.name?.trim() || r.event?.name || "Registration",
				href: `/registrations/${r.id}`,
				note: "Connected to this check-in",
			});
		}
		const er = e?.registration;
		if (er && !er.deletedAt && !regs.some((x) => x.id === er.id)) {
			regs.push({
				id: er.id,
				name: er.name?.trim() || e?.name || "Registration",
				href: `/registrations/${er.id}`,
				note: "Through the calendar event",
			});
		}
	}
	return {
		event:
			e && can(user, "calendar.view")
				? eventLink(e, `repeats from ${dayLabel(e.startsAt, timezone)}`)
				: null,
		plan: null,
		registration: null,
		checkins: [],
		group: groupLink(c.groupEvent, timezone),
		registrations: regs,
		serviceTypeName: c.serviceType?.name ?? null,
		serviceTypeId: c.serviceTypeId,
	};
}

// ─── Things to pick from ───────────────────────────────────────────────────

/** Upcoming calendar events with no registration (registration.manage). */
export async function eventsWithoutRegistration(
	user: AppUser,
	now = new Date(),
): Promise<Choice[]> {
	requirePermission(user, "registration.manage");
	const { timezone } = await getChurchPlace();
	const rows = await db.event.findMany({
		where: {
			deletedAt: null,
			startsAt: { gte: new Date(now.getTime() - 86_400_000) },
			approvalStatus: { not: "rejected" },
			OR: [
				{ registration: null },
				{ registration: { deletedAt: { not: null } } },
			],
		},
		orderBy: { startsAt: "asc" },
		take: 300,
		select: { id: true, name: true, startsAt: true },
	});
	return rows.map((e) => ({
		id: e.id,
		label: `${e.name} — ${dayLabel(e.startsAt, timezone)}`,
	}));
}

/**
 * Registrations free to connect (registration.manage): not on a calendar
 * event and not made for a group event. A connected one never shows up
 * here again until it's disconnected (docs/07 § 113).
 */
export async function registrationsOnTheirOwn(
	user: AppUser,
): Promise<Choice[]> {
	if (!can(user, "registration.manage")) return [];
	const { timezone } = await getChurchPlace();
	const rows = await db.registration.findMany({
		where: {
			deletedAt: null,
			eventId: null,
			groupEventId: null,
			archivedAt: null,
		},
		orderBy: { createdAt: "desc" },
		take: 200,
		select: { id: true, name: true, startsAt: true, createdAt: true },
	});
	return rows.map((r) => ({
		id: r.id,
		label: `${r.name?.trim() || "Untitled registration"} — ${
			r.startsAt
				? dayLabel(r.startsAt, timezone)
				: `made ${dayLabel(r.createdAt, timezone)}`
		}`,
	}));
}

/**
 * Upcoming service plans with no registration, to connect one to
 * (registration.manage + serviceplan.read). The choice id is the plan's
 * calendar event.
 */
export async function plansWithoutRegistration(
	user: AppUser,
	now = new Date(),
): Promise<Choice[]> {
	if (!can(user, "registration.manage") || !can(user, "serviceplan.read")) {
		return [];
	}
	const { timezone } = await getChurchPlace();
	const rows = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			event: {
				deletedAt: null,
				startsAt: { gte: new Date(now.getTime() - 86_400_000) },
				OR: [
					{ registration: null },
					{ registration: { deletedAt: { not: null } } },
				],
			},
		},
		orderBy: { event: { startsAt: "asc" } },
		take: 120,
		select: {
			title: true,
			serviceType: { select: { name: true } },
			event: { select: { id: true, startsAt: true } },
		},
	});
	return rows.map((p) => ({
		id: p.event.id,
		label: `${p.title} — ${dayLabel(p.event.startsAt, timezone)}${
			p.serviceType ? ` · ${p.serviceType.name}` : ""
		}`,
	}));
}

/** Check-ins to pick (not archived). */
export async function checkinChoices(user: AppUser): Promise<Choice[]> {
	if (!can(user, "attendance.view")) return [];
	const rows = await db.checkinEvent.findMany({
		where: { archivedAt: null },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true },
	});
	return rows.map((c) => ({ id: c.id, label: c.name }));
}

/** Calendar events a check-in can follow: not services, first of a series. */
export async function eventsForCheckin(
	user: AppUser,
	now = new Date(),
): Promise<Choice[]> {
	requirePermission(user, "attendance.manage");
	const { timezone } = await getChurchPlace();
	const since = new Date(now.getTime() - 60 * 86_400_000);
	const rows = await db.event.findMany({
		where: {
			deletedAt: null,
			recurrenceParentId: null,
			servicePlan: null,
			OR: [{ recurrenceRule: { not: null } }, { startsAt: { gte: since } }],
		},
		orderBy: [{ startsAt: "asc" }],
		take: 300,
		select: { id: true, name: true, startsAt: true, recurrenceRule: true },
	});
	return rows.map((e) => ({
		id: e.id,
		label: `${e.name} — ${e.recurrenceRule ? "repeats, from " : ""}${dayLabel(e.startsAt, timezone)}`,
	}));
}

export async function serviceTypeChoices(): Promise<Choice[]> {
	const rows = await db.serviceType.findMany({
		where: { isActive: true },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true },
	});
	return rows.map((t) => ({ id: t.id, label: t.name }));
}

/** A registration not on the calendar, to start a new event from. */
export async function registrationForNewEvent(user: AppUser, id: string) {
	requirePermission(user, "registration.manage");
	return db.registration.findFirst({
		where: { id, deletedAt: null, eventId: null },
		select: {
			id: true,
			name: true,
			location: true,
			startsAt: true,
			endsAt: true,
			allDay: true,
		},
	});
}

/**
 * Upcoming group events with no registration, to connect a registration to
 * (registration.manage + group.edit, i.e. staff who look after groups).
 */
export async function groupEventsWithoutRegistration(
	user: AppUser,
	now = new Date(),
): Promise<Choice[]> {
	if (!can(user, "registration.manage") || !can(user, "group.edit")) return [];
	const { timezone } = await getChurchPlace();
	const rows = await db.groupEvent.findMany({
		where: {
			deletedAt: null,
			canceledAt: null,
			startsAt: { gte: new Date(now.getTime() - 86_400_000) },
			group: { deletedAt: null },
			OR: [
				{ registration: null },
				{ registration: { deletedAt: { not: null } } },
			],
		},
		orderBy: { startsAt: "asc" },
		take: 120,
		select: {
			id: true,
			name: true,
			startsAt: true,
			group: { select: { name: true } },
		},
	});
	return rows.map((g) => ({
		id: g.id,
		label: `${g.group.name}: ${g.name} — ${dayLabel(g.startsAt, timezone)}`,
	}));
}
