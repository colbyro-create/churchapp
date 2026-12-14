// Members app Home (docs/07 § 90): the Sunday card (next service, series,
// background photo / video) and "Your week".
// - getNextService / getHomeHero: church-wide, nothing private — every
//   signed-in member sees the same Sunday card.
// - getMyWeek: only the user's own serving, own groups (members only) and
//   family sign-ups, each read through its own already-checked query.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { getMyGroupHighlights } from "@/modules/groups/highlight-queries";
import type { RegistrationRow } from "@/modules/registrations/queries";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";
import { LIVE_WINDOW_MS, type WeekItem, weekItems } from "./home-rules";

export type NextService = {
	startsAt: Date;
	title: string;
	seriesTitle: string | null;
	/** "Week 3" of the series (counting its services so far). */
	seriesWeek: number | null;
	topic: string | null;
};

/** The next service (or the one on now), from the service plans. */
export async function getNextService(
	now = new Date(),
): Promise<NextService | null> {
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
			title: true,
			seriesId: true,
			seriesTitle: true,
			topic: true,
			event: { select: { startsAt: true } },
		},
	});
	if (!plan) return null;
	const seriesWeek = plan.seriesId
		? await db.servicePlan.count({
				where: {
					deletedAt: null,
					seriesId: plan.seriesId,
					event: { deletedAt: null, startsAt: { lte: plan.event.startsAt } },
				},
			})
		: null;
	return {
		startsAt: plan.event.startsAt,
		title: plan.title,
		seriesTitle: plan.seriesTitle,
		seriesWeek,
		topic: plan.topic,
	};
}

export async function getHomeHero(): Promise<{
	imageKey: string | null;
	videoKey: string | null;
}> {
	const row = await db.homeHero.findUnique({
		where: { id: "main" },
		select: { imageKey: true, videoKey: true },
	});
	return { imageKey: row?.imageKey ?? null, videoKey: row?.videoKey ?? null };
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
