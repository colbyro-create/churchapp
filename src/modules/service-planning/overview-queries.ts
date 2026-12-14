// Services Overview (docs/07 § 93): the next service with its order of
// service, how full its team is and the open spots, then the next few
// plans. Coverage comes from the schedule matrix, so it follows the same
// rules (type teams, needs, children hidden) and needs serviceplan.assign.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { getScheduleMatrix } from "@/modules/scheduling/matrix";
import { type PlanCoverage, planCoverage } from "./overview-rules";
import { itemStarts, totalLength } from "./plan-rules";

/** How long after it starts a service still counts as "this one". */
const STILL_ON_MS = 3 * 3600 * 1000;
const COMING = 3;
const PREVIEW_ITEMS = 6;

export type OverviewItem = {
	id: string;
	title: string;
	itemType: string;
	durationSeconds: number | null;
	startsAt: Date;
};

export type OverviewPlan = {
	id: string;
	title: string;
	typeName: string | null;
	startsAt: Date;
	seriesTitle: string | null;
	topic: string | null;
	seriesImageKey: string | null;
	coverage: PlanCoverage | null;
};

export type ServicesOverview = {
	timezone: string;
	next:
		| (OverviewPlan & {
				/** Week number in its series, counting this one. */
				seriesWeek: number | null;
				items: OverviewItem[];
				itemCount: number;
				totalSeconds: number;
				endsAt: Date;
		  })
		| null;
	coming: OverviewPlan[];
	/** Coverage shown (the viewer can schedule people). */
	canAssign: boolean;
	/** People asking to join a team, waiting for a yes (schedulers only). */
	serveRequests: number;
};

/** The first few items, with no section heading left hanging at the end. */
function previewItems<T extends { itemType: string }>(items: T[]): T[] {
	const out = items.slice(0, PREVIEW_ITEMS);
	while (out.at(-1)?.itemType === "header") out.pop();
	return out;
}

export async function getServicesOverview(
	user: AppUser,
	now = new Date(),
): Promise<ServicesOverview> {
	requirePermission(user, "serviceplan.read");
	const { timezone } = await getChurchPlace();
	const plans = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			event: {
				deletedAt: null,
				startsAt: { gte: new Date(now.getTime() - STILL_ON_MS) },
			},
		},
		orderBy: { event: { startsAt: "asc" } },
		take: COMING + 1,
		select: {
			id: true,
			title: true,
			seriesId: true,
			seriesTitle: true,
			topic: true,
			series: { select: { imageKey: true } },
			serviceType: { select: { name: true } },
			event: { select: { startsAt: true } },
		},
	});
	const canAssign = can(user, "serviceplan.assign");
	const serveRequests = canAssign
		? await db.serveRequest.count({
				where: { status: "pending", person: { deletedAt: null } },
			})
		: 0;
	if (plans.length === 0)
		return { timezone, next: null, coming: [], canAssign, serveRequests };

	const first = plans[0] as (typeof plans)[number];
	const [items, before, matrix] = await Promise.all([
		db.servicePlanItem.findMany({
			where: { planId: first.id },
			orderBy: { orderIndex: "asc" },
			select: { id: true, title: true, itemType: true, durationSeconds: true },
		}),
		first.seriesId
			? db.servicePlan.count({
					where: {
						deletedAt: null,
						seriesId: first.seriesId,
						event: {
							deletedAt: null,
							startsAt: { lte: first.event.startsAt },
						},
					},
				})
			: 0,
		// Team leaders see their own teams' spots (docs/07 § 95).
		canAssign || (user.ledTeamIds?.length ?? 0) > 0
			? getScheduleMatrix(user, {
					typeId: null,
					month: first.event.startsAt.toISOString().slice(0, 7),
					planIds: plans.map((p) => p.id),
					count: null,
				})
			: null,
	]);

	const coverageOf = (id: string): PlanCoverage | null => {
		if (!matrix) return null;
		const i = matrix.plans.findIndex((p) => p.id === id);
		return i < 0 ? null : planCoverage(matrix.teams, i);
	};
	const toPlan = (p: (typeof plans)[number]): OverviewPlan => ({
		id: p.id,
		title: p.title,
		typeName: p.serviceType?.name ?? null,
		startsAt: p.event.startsAt,
		seriesTitle: p.seriesTitle,
		topic: p.topic,
		seriesImageKey: p.series?.imageKey ?? null,
		coverage: coverageOf(p.id),
	});

	const starts = itemStarts(items, first.event.startsAt);
	const totalSeconds = totalLength(items);
	return {
		timezone,
		canAssign,
		serveRequests,
		next: {
			...toPlan(first),
			seriesWeek: first.seriesId && before > 0 ? before : null,
			items: previewItems(items).map((it) => ({
				...it,
				startsAt: starts[items.indexOf(it)] ?? first.event.startsAt,
			})),
			itemCount: items.filter((i) => i.itemType !== "header").length,
			totalSeconds,
			endsAt: new Date(first.event.startsAt.getTime() + totalSeconds * 1000),
		},
		coming: plans.slice(1).map(toPlan),
	};
}
