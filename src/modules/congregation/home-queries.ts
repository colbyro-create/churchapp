// Members app Home (docs/07 § 90): the Sunday card (next service, series,
// background photo / video) and "Your week".
// - getNextService / getHomeHero: church-wide, nothing private — every
//   signed-in member sees the same Sunday card.
// - getMyWeek: only the user's own serving, own groups (members only) and
//   family sign-ups, each read through its own already-checked query.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { SUNDAY_SERVICE } from "@/modules/calendar/share/church";
import { getMyGroupHighlights } from "@/modules/groups/highlight-queries";
import type { RegistrationRow } from "@/modules/registrations/queries";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";
import {
	LIVE_WINDOW_MS,
	nextSundayService,
	type WeekItem,
	weekItems,
} from "./home-rules";

export type NextService = {
	/** Null when no plan is made yet (the usual Sunday time is shown). */
	planId: string | null;
	startsAt: Date;
	title: string;
	seriesTitle: string | null;
	/** "Week 3" of the series (counting its services so far). */
	seriesWeek: number | null;
	topic: string | null;
};

/** How far back a past week's series still counts as "the current one". */
const SERIES_CARRY_DAYS = 21;

/**
 * The next service (or the one on now). From the service plans when one is
 * made; otherwise the next regular Sunday (SUNDAY_SERVICE), so the card
 * always has a date and countdown. The series is the plan's own, else the
 * series of a recent past week (counting on), else the newest active
 * series in the library (no week number).
 */
export async function getNextService(
	now: Date,
	timezone: string,
): Promise<NextService> {
	const plan = await db.servicePlan.findFirst({
		where: {
			deletedAt: null,
			event: {
				deletedAt: null,
				startsAt: { gte: new Date(now.getTime() - LIVE_WINDOW_MS) },
			},
		},
		orderBy: { event: { startsAt: "asc" } },
		select: {
			id: true,
			title: true,
			seriesId: true,
			seriesTitle: true,
			topic: true,
			event: { select: { startsAt: true } },
		},
	});
	const startsAt =
		plan?.event.startsAt ??
		nextSundayService(now, timezone, SUNDAY_SERVICE, fromCampusLocal);
	const series = plan?.seriesId
		? { id: plan.seriesId, title: plan.seriesTitle, isPlan: true }
		: await currentSeries(startsAt);
	let seriesWeek: number | null = null;
	if (series?.id) {
		const before = await db.servicePlan.count({
			where: {
				deletedAt: null,
				seriesId: series.id,
				event: { deletedAt: null, startsAt: { lte: startsAt } },
			},
		});
		seriesWeek = series.isPlan ? before : before > 0 ? before + 1 : null;
	}
	return {
		planId: plan?.id ?? null,
		startsAt,
		title: plan?.title ?? "Sunday service",
		seriesTitle: series?.title ?? null,
		seriesWeek,
		topic: plan?.topic ?? null,
	};
}

async function currentSeries(before: Date): Promise<{
	id: string | null;
	title: string | null;
	isPlan: boolean;
} | null> {
	const recent = await db.servicePlan.findFirst({
		where: {
			deletedAt: null,
			seriesId: { not: null },
			series: { isActive: true },
			event: {
				deletedAt: null,
				startsAt: {
					lt: before,
					gte: new Date(before.getTime() - SERIES_CARRY_DAYS * 86400000),
				},
			},
		},
		orderBy: { event: { startsAt: "desc" } },
		select: { seriesId: true, series: { select: { title: true } } },
	});
	if (recent?.seriesId) {
		return {
			id: recent.seriesId,
			title: recent.series?.title ?? null,
			isPlan: false,
		};
	}
	const newest = await db.sermonSeries.findFirst({
		where: { isActive: true },
		orderBy: { createdAt: "desc" },
		select: { title: true },
	});
	return newest ? { id: null, title: newest.title, isPlan: false } : null;
}

export type HomeHero = {
	imageKey: string | null;
	videoKey: string | null;
	/** Spot kept in view when the card crops it, 0–100 (docs/07 § 106). */
	focusX: number;
	focusY: number;
};

export async function getHomeHero(): Promise<HomeHero> {
	const row = await db.homeHero.findUnique({
		where: { id: "main" },
		select: { imageKey: true, videoKey: true, focusX: true, focusY: true },
	});
	return {
		imageKey: row?.imageKey ?? null,
		videoKey: row?.videoKey ?? null,
		focusX: row?.focusX ?? 50,
		focusY: row?.focusY ?? 50,
	};
}

function timeText(d: Date, timezone: string) {
	return d
		.toLocaleTimeString("en-US", {
			hour: "numeric",
			minute: "2-digit",
			timeZone: timezone,
		})
		.replace(":00", "");
}

/**
 * "Your week": the next 7 days of the user's serving, their groups'
 * meetings and updates, and the family's sign-ups (registrations come in
 * already read for the page, via listRegistrations).
 */
export async function getMyWeek(
	user: AppUser,
	registrations: RegistrationRow[],
	timezone: string,
	now = new Date(),
): Promise<WeekItem[]> {
	const [assignments, highlights] = await Promise.all([
		listMyAssignments(user),
		getMyGroupHighlights(user, now),
	]);
	const items: WeekItem[] = [];
	for (const a of assignments) {
		if (a.status === "declined") continue;
		items.push({
			key: `serve-${a.id}`,
			kind: "serving",
			tone: "teal",
			title: `${a.teamPosition.name} · ${a.plan.title}`,
			detail:
				a.status === "confirmed"
					? `You're on · ${timeText(a.plan.event.startsAt, timezone)}`
					: "Can you serve?",
			at: a.plan.event.startsAt,
			href: "/my/serving",
			...(a.status === "unconfirmed"
				? { acceptId: a.id, planId: a.plan.id }
				: {}),
		});
	}
	for (const [groupId, h] of highlights) {
		const meet = h.nextMeeting;
		if (h.update) {
			items.push({
				key: `group-${groupId}`,
				kind: "group",
				tone: "coral",
				title: h.groupName,
				detail: h.update.text,
				at: meet && !meet.canceled ? meet.startsAt : now,
				href: `/my/groups/${groupId}`,
			});
		} else if (meet) {
			items.push({
				key: `group-${groupId}`,
				kind: "group",
				tone: meet.canceled ? "coral" : "sage",
				title: h.groupName,
				detail: meet.canceled
					? `Cancelled · ${meet.name}`
					: `${meet.name} · ${timeText(meet.startsAt, timezone)}`,
				at: meet.startsAt,
				href: `/my/groups/${groupId}`,
			});
		}
	}
	for (const r of registrations) {
		if (r.mineCount <= 0 || !r.startsAt) continue;
		items.push({
			key: `signup-${r.id}`,
			kind: "signup",
			tone: "sun",
			title: r.eventName,
			detail: `${r.mineCount === 1 ? "1 person" : `${r.mineCount} people`}${r.allDay ? "" : ` · ${timeText(r.startsAt, timezone)}`}`,
			at: r.startsAt,
			href: `/my/signups/${r.id}`,
		});
	}
	return weekItems(items, now, timezone);
}
