// "Join us Sunday" (docs/07 § 111): the public facts about one service —
// date, time, series and topic. Nothing else from the plan (no order of
// service, no team) is ever shown.
import "server-only";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { SUNDAY_SERVICE } from "@/modules/calendar/share/church";
import {
	LIVE_WINDOW_MS,
	nextSundayService,
} from "@/modules/congregation/home-rules";

export type SundayInvite = {
	planId: string | null;
	startsAt: Date;
	seriesTitle: string | null;
	seriesImageKey: string | null;
	topic: string | null;
};

const select = {
	id: true,
	seriesTitle: true,
	topic: true,
	series: { select: { title: true, imageKey: true } },
	event: { select: { startsAt: true } },
} as const;

/** That plan if it's still to come; otherwise the next service. */
export async function getSundayInvite(
	planId: string | null,
	now: Date,
	timezone: string,
): Promise<SundayInvite> {
	const soon = new Date(now.getTime() - LIVE_WINDOW_MS);
	const plan =
		(planId
			? await db.servicePlan.findFirst({
					where: {
						id: planId,
						deletedAt: null,
						event: { deletedAt: null, startsAt: { gte: soon } },
					},
					select,
				})
			: null) ??
		(await db.servicePlan.findFirst({
			where: {
				deletedAt: null,
				event: { deletedAt: null, startsAt: { gte: soon } },
			},
			orderBy: { event: { startsAt: "asc" } },
			select,
		}));
	if (!plan) {
		return {
			planId: null,
			startsAt: nextSundayService(
				now,
				timezone,
				SUNDAY_SERVICE,
				fromCampusLocal,
			),
			seriesTitle: null,
			seriesImageKey: null,
			topic: null,
		};
	}
	return {
		planId: plan.id,
		startsAt: plan.event.startsAt,
		seriesTitle: plan.series?.title ?? plan.seriesTitle ?? null,
		seriesImageKey: plan.series?.imageKey ?? null,
		topic: plan.topic,
	};
}
