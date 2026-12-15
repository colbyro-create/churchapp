// Sunday run sheet (docs/07 § 101): one screen for the person running a
// service — the order of service with what's on now, who's serving and who
// hasn't answered, open spots, kids checked in and headcounts so far.
// Schedulers only (serviceplan.assign). Children on teams show as "Youth
// volunteer" with no phone unless the viewer may see minors.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { displayName } from "@/modules/people/display";
import { getScheduleMatrix } from "@/modules/scheduling/matrix";
import { planCoverage } from "./overview-rules";
import { itemStarts } from "./plan-rules";
import {
	currentItemIndex,
	groupByTeam,
	type RunStatus,
	type RunTeam,
} from "./run-rules";

/** A service stays "today's" until 3 hours after it starts. */
const STILL_ON_MS = 3 * 3600 * 1000;

export type RunPerson = {
	assignmentId: string;
	name: string;
	team: string;
	position: string;
	status: RunStatus;
	phone: string | null;
};

export type RunSheet = {
	timezone: string;
	plan: {
		id: string;
		title: string;
		startsAt: Date;
		seriesTitle: string | null;
		topic: string | null;
	};
	items: {
		id: string;
		title: string;
		itemType: string;
		durationSeconds: number | null;
		startsAt: Date;
		notes: string | null;
	}[];
	/** Index of the item on now (-1 before, items.length after). */
	current: number;
	teams: RunTeam<RunPerson>[];
	openSpots: number | null;
	/** Kids check-in + headcounts (null without attendance access). */
	attendance: {
		kidsIn: number;
		prechecked: number;
		rooms: { name: string; count: number }[];
		headcounts: { name: string; total: number }[];
		headcountTotal: number;
	} | null;
	/** Other plans around today, to switch between. */
	others: { id: string; title: string; startsAt: Date }[];
};

export async function getRunSheet(
	user: AppUser,
	{ planId, now = new Date() }: { planId?: string | null; now?: Date } = {},
): Promise<RunSheet | null> {
	requirePermission(user, "serviceplan.assign");
	const { timezone } = await getChurchPlace();
	const upcoming = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			event: {
				deletedAt: null,
				startsAt: { gte: new Date(now.getTime() - STILL_ON_MS) },
			},
		},
		orderBy: { event: { startsAt: "asc" } },
		take: 4,
		select: { id: true, title: true, event: { select: { startsAt: true } } },
	});
	const id = planId ?? upcoming[0]?.id;
	if (!id) return null;
	const plan = await db.servicePlan.findFirst({
		where: { id, deletedAt: null, event: { deletedAt: null } },
		select: {
			id: true,
			title: true,
			seriesTitle: true,
			topic: true,
			event: { select: { startsAt: true } },
			items: {
				orderBy: { orderIndex: "asc" },
				select: {
					id: true,
					title: true,
					itemType: true,
					durationSeconds: true,
					notes: true,
				},
			},
			assignments: {
				where: { person: { deletedAt: null } },
				select: {
					id: true,
					status: true,
					teamPosition: {
						select: {
							name: true,
							defaultMinistry: { select: { name: true } },
						},
					},
					person: {
						select: {
							firstName: true,
							nickname: true,
							lastName: true,
							phone: true,
							birthdate: true,
						},
					},
				},
			},
		},
	});
	if (!plan) return null;
	const startsAt = plan.event.startsAt;
	const seesMinors = can(user, "people.read_minors");

	const people: RunPerson[] = plan.assignments.map((a) => {
		const hidden = !seesMinors && isProtectedMinor(a.person.birthdate, now);
		return {
			assignmentId: a.id,
			name: hidden ? "Youth volunteer" : displayName(a.person),
			team: a.teamPosition.defaultMinistry?.name ?? "Other",
			position: a.teamPosition.name,
			status: a.status,
			phone: hidden ? null : a.person.phone,
		};
	});

	const starts = itemStarts(plan.items, startsAt);
	const items = plan.items.map((it, i) => ({
		...it,
		startsAt: starts[i] ?? startsAt,
	}));

	const [matrix, attendance] = await Promise.all([
		getScheduleMatrix(user, {
			typeId: null,
			month: startsAt.toISOString().slice(0, 7),
			planIds: [plan.id],
			count: null,
		}).catch(() => null),
		can(user, "attendance.view") ? attendanceFor(plan.id) : null,
	]);
	const idx = matrix?.plans.findIndex((p) => p.id === plan.id) ?? -1;
	const coverage = matrix && idx >= 0 ? planCoverage(matrix.teams, idx) : null;

	return {
		timezone,
		plan: {
			id: plan.id,
			title: plan.title,
			startsAt,
			seriesTitle: plan.seriesTitle,
			topic: plan.topic,
		},
		items,
		current: currentItemIndex(plan.items, starts, now),
		teams: groupByTeam(people),
		openSpots: coverage ? Math.max(0, coverage.needed - coverage.filled) : null,
		attendance,
		others: upcoming
			.filter((p) => p.id !== plan.id)
			.map((p) => ({ id: p.id, title: p.title, startsAt: p.event.startsAt })),
	};
}

async function attendanceFor(servicePlanId: string) {
	const sessions = await db.checkinSession.findMany({
		where: { servicePlanId },
		select: {
			headcounts: {
				select: { total: true, category: { select: { name: true } } },
			},
			checkins: {
				where: { checkedOutAt: null },
				select: { pending: true, room: { select: { name: true } } },
			},
		},
	});
	const rooms = new Map<string, number>();
	let kidsIn = 0;
	let prechecked = 0;
	const heads = new Map<string, number>();
	for (const s of sessions) {
		for (const c of s.checkins) {
			if (c.pending) {
				prechecked++;
				continue;
			}
			kidsIn++;
			const room = c.room?.name ?? "No room";
			rooms.set(room, (rooms.get(room) ?? 0) + 1);
		}
		for (const h of s.headcounts) {
			heads.set(h.category.name, (heads.get(h.category.name) ?? 0) + h.total);
		}
	}
	const headcounts = [...heads.entries()].map(([name, total]) => ({
		name,
		total,
	}));
	return {
		kidsIn,
		prechecked,
		rooms: [...rooms.entries()]
			.map(([name, count]) => ({ name, count }))
			.sort((a, b) => a.name.localeCompare(b.name)),
		headcounts,
		headcountTotal: headcounts.reduce((n, h) => n + h.total, 0),
	};
}
