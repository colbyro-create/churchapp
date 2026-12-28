// Attendance reads (docs/07 § 68).
//
//   • Reports, event lists, settings pages → attendance.view
//   • The headcount screen → attendance.count (scoped to the event's
//     counting teams, e.g. Ushers)

import "server-only";
import type { AttendanceGroup } from "@prisma/client";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import {
	can,
	type HeadcountResource,
	requirePermission,
} from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	AGE_GROUP_LABEL,
	AGE_GROUPS,
	addDays,
	buildReport,
	type ReportParams,
	type Series,
	type SessionCounts,
} from "./report";
import {
	mergeSessions,
	type Occurrence,
	parseSessionKey,
	type SessionRow,
	type StoredSession,
} from "./sessions";

export function dayKeyIn(d: Date, timezone: string): string {
	return d.toLocaleDateString("en-CA", { timeZone: timezone });
}

export async function churchToday(now = new Date()): Promise<string> {
	const { timezone } = await getChurchPlace();
	return dayKeyIn(now, timezone);
}

// ─── Who counts ─────────────────────────────────────────────────────────────

/** People on an event's counting teams (roster + team leaders). */
export async function counterPersonIds(
	checkinEventId: string,
): Promise<string[]> {
	const teams = await db.checkinCounterTeam.findMany({
		where: { checkinEventId, ministry: { isActive: true } },
		select: { ministryId: true },
	});
	const ids = teams.map((t) => t.ministryId);
	if (!ids.length) return [];
	const [roster, leaders] = await Promise.all([
		db.positionVolunteer.findMany({
			where: {
				teamPosition: { defaultMinistryId: { in: ids }, isActive: true },
				person: { deletedAt: null },
			},
			select: { personId: true },
		}),
		db.teamLeader.findMany({
			where: { ministryId: { in: ids }, person: { deletedAt: null } },
			select: { personId: true },
		}),
	]);
	return [...new Set([...roster, ...leaders].map((r) => r.personId))];
}

export async function headcountResource(
	checkinEventId: string,
): Promise<HeadcountResource> {
	return { counterPersonIds: await counterPersonIds(checkinEventId) };
}

/**
 * Admins, staff and leaders with Check-ins edit may count a date added by
 * hand. Counting-team members (ushers) only count services that are set up
 * for check-ins — a plan or calendar date (docs/07 § 71).
 */
export function canCountAnyDate(user: AppUser): boolean {
	return can(user, "attendance.count", { counterPersonIds: [] });
}

/** Events this person may count (all of them for admins / staff / Check-ins edit). */
async function countableEventIds(user: AppUser): Promise<string[]> {
	const active = await db.checkinEvent.findMany({
		where: { archivedAt: null },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true },
	});
	const everyone = active.map((e) => e.id);
	// Admin / staff / Check-ins edit: true for any resource.
	if (canCountAnyDate(user)) return everyone;
	if (!user.personId) return [];
	const out: string[] = [];
	for (const id of everyone) {
		if (can(user, "attendance.count", await headcountResource(id)))
			out.push(id);
	}
	return out;
}

// ─── Event list + settings ──────────────────────────────────────────────────

export type CheckinEventRow = {
	id: string;
	name: string;
	linkText: string;
	groups: string[];
	counterTeams: string[];
	archived: boolean;
	lastDay: string | null;
	lastTotal: number | null;
};

export async function listCheckinEvents(
	user: AppUser,
	opts: { includeArchived?: boolean } = {},
): Promise<CheckinEventRow[]> {
	requirePermission(user, "attendance.view");
	const { timezone } = await getChurchPlace();
	const events = await db.checkinEvent.findMany({
		where: opts.includeArchived ? {} : { archivedAt: null },
		orderBy: [{ archivedAt: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			archivedAt: true,
			serviceType: { select: { name: true } },
			calendarEvent: { select: { name: true } },
			categories: {
				where: { isActive: true },
				orderBy: { sortOrder: "asc" },
				select: { name: true },
			},
			counterTeams: { select: { ministry: { select: { name: true } } } },
			sessions: {
				where: { headcounts: { some: {} } },
				orderBy: { startsAt: "desc" },
				take: 1,
				select: { startsAt: true, headcounts: { select: { total: true } } },
			},
		},
	});
	return events.map((e) => {
		const last = e.sessions[0];
		return {
			id: e.id,
			name: e.name,
			linkText: e.serviceType
				? `Every ${e.serviceType.name} plan`
				: e.calendarEvent
					? `Calendar: ${e.calendarEvent.name}`
					: "Dates added by hand",
			groups: e.categories.map((c) => c.name),
			counterTeams: e.counterTeams.map((t) => t.ministry.name).sort(),
			archived: e.archivedAt !== null,
			lastDay: last ? dayKeyIn(last.startsAt, timezone) : null,
			lastTotal: last ? last.headcounts.reduce((n, h) => n + h.total, 0) : null,
		};
	});
}

export type CategoryRow = {
	id: string;
	name: string;
	ageGroup: AttendanceGroup;
	color: number;
	isActive: boolean;
};

export type CheckinEventDetail = {
	id: string;
	name: string;
	description: string | null;
	serviceTypeId: string | null;
	serviceTypeName: string | null;
	calendarEventId: string | null;
	calendarEventName: string | null;
	defaultTime: string | null;
	/** "printer" | "stickers" (docs/07 § 138). */
	checkinStyle: string;
	archived: boolean;
	categories: CategoryRow[];
	counterTeamIds: string[];
	counterTeams: { id: string; name: string }[];
	counterCount: number;
};

export async function getCheckinEvent(
	user: AppUser,
	id: string,
): Promise<CheckinEventDetail> {
	requirePermission(user, "attendance.view");
	const e = await db.checkinEvent.findUnique({
		where: { id },
		select: {
			id: true,
			name: true,
			description: true,
			serviceTypeId: true,
			serviceType: { select: { name: true } },
			calendarEventId: true,
			calendarEvent: { select: { name: true } },
			defaultTime: true,
			checkinStyle: true,
			archivedAt: true,
			categories: {
				orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }],
				select: {
					id: true,
					name: true,
					ageGroup: true,
					color: true,
					isActive: true,
				},
			},
			counterTeams: {
				select: { ministry: { select: { id: true, name: true } } },
			},
		},
	});
	if (!e) throw new NotFoundError("That event isn't here.");
	const counters = await counterPersonIds(e.id);
	return {
		id: e.id,
		name: e.name,
		description: e.description,
		serviceTypeId: e.serviceTypeId,
		serviceTypeName: e.serviceType?.name ?? null,
		calendarEventId: e.calendarEventId,
		calendarEventName: e.calendarEvent?.name ?? null,
		defaultTime: e.defaultTime,
		checkinStyle: e.checkinStyle,
		archived: e.archivedAt !== null,
		categories: e.categories,
		counterTeamIds: e.counterTeams.map((t) => t.ministry.id),
		counterTeams: e.counterTeams
			.map((t) => t.ministry)
			.sort((a, b) => a.name.localeCompare(b.name)),
		counterCount: counters.length,
	};
}

/** Choices for the settings page: service types, teams, calendar events. */
export async function checkinEventChoices(user: AppUser) {
	requirePermission(user, "attendance.manage");
	const since = new Date(Date.now() - 60 * 86_400_000);
	const [serviceTypes, teams, calendarEvents] = await Promise.all([
		db.serviceType.findMany({
			where: { isActive: true },
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true },
		}),
		db.ministry.findMany({
			where: { isActive: true },
			orderBy: { name: "asc" },
			select: { id: true, name: true },
		}),
		db.event.findMany({
			where: {
				deletedAt: null,
				recurrenceParentId: null,
				servicePlan: null,
				OR: [{ recurrenceRule: { not: null } }, { startsAt: { gte: since } }],
			},
			orderBy: [{ name: "asc" }, { startsAt: "asc" }],
			take: 300,
			select: { id: true, name: true, startsAt: true, recurrenceRule: true },
		}),
	]);
	const { timezone } = await getChurchPlace();
	return {
		serviceTypes,
		teams,
		calendarEvents: calendarEvents.map((e) => ({
			id: e.id,
			label: `${e.name} — ${e.recurrenceRule ? "repeats, from " : ""}${e.startsAt.toLocaleDateString("en-US", { timeZone: timezone, month: "short", day: "numeric", year: "numeric" })}`,
		})),
	};
}

// ─── Sessions ───────────────────────────────────────────────────────────────

/** Plans / calendar dates + stored sessions between two instants, newest first. */
export async function eventSessions(
	checkinEventId: string,
	from: Date,
	to: Date,
): Promise<SessionRow[]> {
	const e = await db.checkinEvent.findUnique({
		where: { id: checkinEventId },
		select: { serviceTypeId: true, calendarEventId: true },
	});
	if (!e) return [];
	const occurrences: Occurrence[] = [];
	if (e.serviceTypeId) {
		const plans = await db.servicePlan.findMany({
			where: {
				serviceTypeId: e.serviceTypeId,
				deletedAt: null,
				checkinsOn: true,
				event: { deletedAt: null, startsAt: { gte: from, lte: to } },
			},
			select: {
				id: true,
				title: true,
				event: { select: { id: true, startsAt: true } },
			},
		});
		for (const p of plans) {
			occurrences.push({
				startsAt: p.event.startsAt,
				title: p.title,
				servicePlanId: p.id,
				eventId: null,
			});
		}
	} else if (e.calendarEventId) {
		const events = await db.event.findMany({
			where: {
				deletedAt: null,
				OR: [
					{ id: e.calendarEventId },
					{ recurrenceParentId: e.calendarEventId },
				],
				startsAt: { gte: from, lte: to },
			},
			select: { id: true, name: true, startsAt: true },
		});
		for (const ev of events) {
			occurrences.push({
				startsAt: ev.startsAt,
				title: ev.name,
				servicePlanId: null,
				eventId: ev.id,
			});
		}
	}
	const stored = await db.checkinSession.findMany({
		where: { checkinEventId, startsAt: { gte: from, lte: to } },
		select: {
			id: true,
			startsAt: true,
			servicePlanId: true,
			eventId: true,
			note: true,
			headcounts: { select: { total: true } },
			servicePlan: { select: { checkinsOn: true } },
			_count: { select: { checkins: { where: { pending: false } } } },
		},
	});
	return mergeSessions(
		occurrences,
		stored
			// A plan with check-ins turned off drops out unless it was already counted.
			.filter(
				(s) =>
					s.servicePlan?.checkinsOn !== false ||
					s.headcounts.length > 0 ||
					s._count.checkins > 0,
			)
			.map(
				(s): StoredSession => ({
					id: s.id,
					startsAt: s.startsAt,
					servicePlanId: s.servicePlanId,
					eventId: s.eventId,
					note: s.note,
					total: s.headcounts.reduce((n, h) => n + h.total, 0),
					counted: s.headcounts.length,
				}),
			),
	);
}

/** Leader app: an event's sessions over the last `days` days (and 2 weeks ahead). */
export async function listSessionsForEvent(
	user: AppUser,
	checkinEventId: string,
	days = 120,
): Promise<SessionRow[]> {
	requirePermission(user, "attendance.view");
	const now = Date.now();
	return eventSessions(
		checkinEventId,
		new Date(now - days * 86_400_000),
		new Date(now + 14 * 86_400_000),
	);
}

// ─── The headcount screen ───────────────────────────────────────────────────

export type CountScreen = {
	event: { id: string; name: string };
	key: string;
	startsAt: Date;
	title: string | null;
	note: string | null;
	sessionId: string | null;
	categories: (CategoryRow & { total: number | null; auto: boolean })[];
	updatedAt: Date | null;
	updatedBy: string | null;
	canManage: boolean;
};

/** What to show on the count screen for one session key. Throws if not allowed. */
export async function getCountScreen(
	user: AppUser,
	checkinEventId: string,
	rawKey: string,
): Promise<CountScreen> {
	const event = await db.checkinEvent.findUnique({
		where: { id: checkinEventId },
		select: {
			id: true,
			name: true,
			serviceTypeId: true,
			calendarEventId: true,
			archivedAt: true,
			categories: {
				orderBy: { sortOrder: "asc" },
				select: {
					id: true,
					name: true,
					ageGroup: true,
					color: true,
					isActive: true,
				},
			},
		},
	});
	if (!event) throw new NotFoundError("That event isn't here.");
	requirePermission(
		user,
		"attendance.count",
		await headcountResource(event.id),
	);
	const key = parseSessionKey(rawKey);
	if (!key) throw new NotFoundError("That date isn't here.");
	if (key.kind === "date" && !canCountAnyDate(user))
		throw new ForbiddenError(
			"Headcounts are only for services set up for check-ins.",
		);
	const { timezone } = await getChurchPlace();
	let startsAt: Date;
	let title: string | null = null;
	let session: {
		id: string;
		note: string | null;
		headcounts: {
			categoryId: string;
			total: number;
			fromCheckins: boolean;
			updatedAt: Date;
			updatedBy: { firstName: string; lastName: string } | null;
		}[];
	} | null = null;
	const sessionSelect = {
		id: true,
		note: true,
		startsAt: true,
		headcounts: {
			select: {
				categoryId: true,
				total: true,
				fromCheckins: true,
				updatedAt: true,
				updatedBy: { select: { firstName: true, lastName: true } },
			},
		},
	} as const;
	if (key.kind === "session") {
		const s = await db.checkinSession.findFirst({
			where: { id: key.id, checkinEventId: event.id },
			select: {
				...sessionSelect,
				servicePlan: { select: { title: true } },
				event: { select: { name: true } },
			},
		});
		if (!s) throw new NotFoundError("That date isn't here.");
		startsAt = s.startsAt;
		title = s.servicePlan?.title ?? s.event?.name ?? null;
		session = s;
	} else if (key.kind === "plan") {
		const p = await db.servicePlan.findFirst({
			where: {
				id: key.id,
				deletedAt: null,
				serviceTypeId: event.serviceTypeId ?? "__none__",
				event: { deletedAt: null },
			},
			select: {
				title: true,
				checkinsOn: true,
				event: { select: { startsAt: true } },
			},
		});
		if (!p) throw new NotFoundError("That service isn't here.");
		startsAt = p.event.startsAt;
		title = p.title;
		session = await db.checkinSession.findFirst({
			where: { checkinEventId: event.id, servicePlanId: key.id },
			select: sessionSelect,
		});
		if (!p.checkinsOn && !session)
			throw new NotFoundError("Check-ins are turned off for this service.");
	} else if (key.kind === "event") {
		const ev = await db.event.findFirst({
			where: {
				id: key.id,
				deletedAt: null,
				OR: [
					{ id: event.calendarEventId ?? "__none__" },
					{ recurrenceParentId: event.calendarEventId ?? "__none__" },
				],
			},
			select: { name: true, startsAt: true },
		});
		if (!ev) throw new NotFoundError("That date isn't here.");
		startsAt = ev.startsAt;
		title = ev.name;
		session = await db.checkinSession.findFirst({
			where: { checkinEventId: event.id, eventId: key.id },
			select: sessionSelect,
		});
	} else {
		startsAt = fromCampusLocal(`${key.day}T${key.time}`, timezone);
		session = await db.checkinSession.findUnique({
			where: {
				checkinEventId_startsAt: { checkinEventId: event.id, startsAt },
			},
			select: sessionSelect,
		});
	}
	const counts = new Map(
		session?.headcounts.map((h) => [h.categoryId, h]) ?? [],
	);
	const latest = session?.headcounts
		.slice()
		.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
	return {
		event: { id: event.id, name: event.name },
		key: rawKey,
		startsAt,
		title,
		note: session?.note ?? null,
		sessionId: session?.id ?? null,
		// Archived groups only show when this session already has a number for them.
		categories: event.categories
			.filter((c) => c.isActive || counts.has(c.id))
			.map((c) => ({
				...c,
				total: counts.get(c.id)?.total ?? null,
				auto: counts.get(c.id)?.fromCheckins ?? false,
			})),
		updatedAt: latest?.updatedAt ?? null,
		updatedBy: latest?.updatedBy
			? `${latest.updatedBy.firstName} ${latest.updatedBy.lastName}`.trim()
			: null,
		canManage: can(user, "attendance.manage"),
	};
}

export type MyCountEvent = {
	id: string;
	name: string;
	sessions: SessionRow[];
};

/**
 * Members app (ushers): events this person may count, each with its dates
 * from the last week through tomorrow.
 */
export async function myHeadcountEvents(
	user: AppUser,
): Promise<MyCountEvent[]> {
	const ids = await countableEventIds(user);
	if (!ids.length) return [];
	// Only events that follow Services plans (or calendar dates): ushers count
	// services set up for check-ins, never a date typed in by hand.
	const events = await db.checkinEvent.findMany({
		where: {
			id: { in: ids },
			OR: [
				{ serviceTypeId: { not: null } },
				{ calendarEventId: { not: null } },
			],
		},
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true },
	});
	const now = Date.now();
	const from = new Date(now - 8 * 86_400_000);
	const to = new Date(now + 36 * 3_600_000);
	return Promise.all(
		events.map(async (e) => ({
			id: e.id,
			name: e.name,
			sessions: await eventSessions(e.id, from, to),
		})),
	);
}

/** Does this person count for any event? (Shows the Headcounts card.) */
export async function canCountAnything(user: AppUser): Promise<boolean> {
	const ids = await countableEventIds(user);
	if (!ids.length) return false;
	return (
		(await db.checkinEvent.count({
			where: {
				id: { in: ids },
				OR: [
					{ serviceTypeId: { not: null } },
					{ calendarEventId: { not: null } },
				],
			},
		})) > 0
	);
}

// ─── Reports ────────────────────────────────────────────────────────────────

export type ReportEventChoice = { id: string; name: string; archived: boolean };

export type AttendanceData = {
	params: ReportParams;
	events: ReportEventChoice[];
	series: Series[];
	report: ReturnType<typeof buildReport>;
	/** Headcount groups of the events in view, for the Groups filter. */
	groupChoices: {
		id: string;
		name: string;
		color: number;
		eventName: string;
	}[];
	/** Every counted session in range (for the "every session" download). */
	sessionRows: {
		day: string;
		time: string;
		event: string;
		counts: Record<string, number>;
		total: number;
	}[];
};

/** First counted day, for "Everything". */
export async function earliestCountedDay(
	user: AppUser,
): Promise<string | null> {
	requirePermission(user, "attendance.view");
	const first = await db.checkinSession.findFirst({
		where: { headcounts: { some: {} } },
		orderBy: { startsAt: "asc" },
		select: { startsAt: true },
	});
	if (!first) return null;
	const { timezone } = await getChurchPlace();
	return dayKeyIn(first.startsAt, timezone);
}

export async function attendanceData(
	user: AppUser,
	params: ReportParams,
): Promise<AttendanceData> {
	requirePermission(user, "attendance.view");
	const { timezone } = await getChurchPlace();
	const allEvents = await db.checkinEvent.findMany({
		orderBy: [{ archivedAt: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			archivedAt: true,
			categories: {
				orderBy: { sortOrder: "asc" },
				select: {
					id: true,
					name: true,
					color: true,
					ageGroup: true,
					isActive: true,
				},
			},
		},
	});
	const chosen = params.events.filter((id) =>
		allEvents.some((e) => e.id === id),
	);
	const eventIds = chosen.length
		? chosen
		: allEvents.filter((e) => !e.archivedAt).map((e) => e.id);
	const p: ReportParams = {
		...params,
		events: chosen,
		mode: chosen.length === 1 ? params.mode : "age",
	};
	// Widen by a day each side: day keys are church time, instants are UTC.
	const sessions = await db.checkinSession.findMany({
		where: {
			checkinEventId: { in: eventIds },
			startsAt: {
				gte: new Date(`${addDays(p.from, -1)}T00:00:00Z`),
				lt: new Date(`${addDays(p.to, 2)}T00:00:00Z`),
			},
			headcounts: { some: {} },
		},
		orderBy: { startsAt: "asc" },
		select: {
			startsAt: true,
			checkinEvent: { select: { name: true } },
			headcounts: {
				select: {
					total: true,
					categoryId: true,
					category: { select: { ageGroup: true } },
				},
			},
		},
	});
	const catById = new Map(
		allEvents.flatMap((e) => e.categories).map((c) => [c.id, c]),
	);
	// Groups filter (null = every group).
	const keep = (categoryId: string) =>
		p.groups === null || p.groups.includes(categoryId);
	for (const s of sessions)
		s.headcounts = s.headcounts.filter((h) => keep(h.categoryId));
	const groupChoices = allEvents
		.filter((e) => eventIds.includes(e.id))
		.flatMap((e) =>
			e.categories
				.filter((c) => c.isActive)
				.map((c) => ({
					id: c.id,
					name: c.name,
					color: c.color,
					eventName: e.name,
				})),
		);
	let series: Series[];
	if (p.mode === "group") {
		const ev = allEvents.find((e) => e.id === chosen[0]);
		const used = new Set(
			sessions.flatMap((s) => s.headcounts.map((h) => h.categoryId)),
		);
		series = (ev?.categories ?? [])
			.filter((c) => (c.isActive || used.has(c.id)) && keep(c.id))
			.map((c) => ({ key: c.id, label: c.name, color: c.color }));
	} else {
		const used = new Set(
			sessions.flatMap((s) => s.headcounts.map((h) => h.category.ageGroup)),
		);
		series = AGE_GROUPS.filter((g) => used.has(g.key)).map((g) => ({
			key: g.key,
			label: AGE_GROUP_LABEL[g.key],
			color: g.color,
		}));
	}
	const counted: SessionCounts[] = [];
	const sessionRows: AttendanceData["sessionRows"] = [];
	for (const s of sessions) {
		const day = dayKeyIn(s.startsAt, timezone);
		if (day < p.from || day > p.to) continue;
		if (!s.headcounts.length) continue; // only filtered-out groups
		const counts: Record<string, number> = {};
		const byGroup: Record<string, number> = {};
		for (const h of s.headcounts) {
			const k = p.mode === "group" ? h.categoryId : h.category.ageGroup;
			counts[k] = (counts[k] ?? 0) + h.total;
			const name = catById.get(h.categoryId)?.name ?? "Other";
			byGroup[name] = (byGroup[name] ?? 0) + h.total;
		}
		counted.push({ day, counts });
		sessionRows.push({
			day,
			time: s.startsAt.toLocaleTimeString("en-US", {
				timeZone: timezone,
				hour: "numeric",
				minute: "2-digit",
			}),
			event: s.checkinEvent.name,
			counts: byGroup,
			total: s.headcounts.reduce((n, h) => n + h.total, 0),
		});
	}
	return {
		params: p,
		events: allEvents.map((e) => ({
			id: e.id,
			name: e.name,
			archived: e.archivedAt !== null,
		})),
		series,
		report: buildReport(counted, series, p),
		sessionRows,
		groupChoices,
	};
}

/** Headcount total for a service plan (Services → plan page card). */
export async function planAttendance(
	user: AppUser,
	servicePlanId: string,
): Promise<{ eventId: string; key: string; total: number | null }[]> {
	if (!can(user, "attendance.view")) return [];
	const plan = await db.servicePlan.findUnique({
		where: { id: servicePlanId },
		select: { serviceTypeId: true, checkinsOn: true },
	});
	if (!plan?.serviceTypeId) return [];
	const events = await db.checkinEvent.findMany({
		where: { serviceTypeId: plan.serviceTypeId, archivedAt: null },
		select: {
			id: true,
			sessions: {
				where: { servicePlanId },
				select: { id: true, headcounts: { select: { total: true } } },
			},
		},
	});
	return events.flatMap((e) => {
		const s = e.sessions[0];
		if (!plan.checkinsOn && !s?.headcounts.length) return [];
		return {
			eventId: e.id,
			key: s ? `s_${s.id}` : `p_${servicePlanId}`,
			total: s?.headcounts.length
				? s.headcounts.reduce((n, h) => n + h.total, 0)
				: null,
		};
	});
}

// ─── Services ↔ check-ins (docs/07 § 71) ───────────────────────────────────

export type PlanCheckins = {
	/** Check-in events that follow this plan's service type. */
	events: { id: string; name: string }[];
	on: boolean;
};

/** Check-in events following a service type (for the New plan form). */
export async function checkinEventsForType(
	user: AppUser,
	serviceTypeId: string,
): Promise<{ id: string; name: string }[]> {
	requirePermission(user, "serviceplan.read");
	return db.checkinEvent.findMany({
		where: { serviceTypeId, archivedAt: null },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true },
	});
}

/** The plan page's Check-ins card. */
export async function planCheckins(
	user: AppUser,
	servicePlanId: string,
): Promise<PlanCheckins | null> {
	requirePermission(user, "serviceplan.read");
	const plan = await db.servicePlan.findUnique({
		where: { id: servicePlanId },
		select: { serviceTypeId: true, checkinsOn: true },
	});
	if (!plan?.serviceTypeId) return null;
	return {
		events: await checkinEventsForType(user, plan.serviceTypeId),
		on: plan.checkinsOn,
	};
}
