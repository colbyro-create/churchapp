// Sermon series library reads (docs/07 § 62).
import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export type SeriesListRow = {
	id: string;
	title: string;
	description: string | null;
	imageKey: string | null;
	isActive: boolean;
	weeks: number;
	firstAt: Date | null;
	lastAt: Date | null;
};

const livePlan = { deletedAt: null, event: { deletedAt: null } } as const;

/** Every series, newest first (by their latest week, then by when made). */
export async function listSeries(user: AppUser): Promise<SeriesListRow[]> {
	requirePermission(user, "serviceplan.read");
	const rows = await db.sermonSeries.findMany({
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			title: true,
			description: true,
			imageKey: true,
			isActive: true,
			plans: {
				where: livePlan,
				select: { event: { select: { startsAt: true } } },
			},
		},
	});
	const out = rows.map((s) => {
		const dates = s.plans.map((p) => p.event.startsAt.getTime());
		return {
			id: s.id,
			title: s.title,
			description: s.description,
			imageKey: s.imageKey,
			isActive: s.isActive,
			weeks: dates.length,
			firstAt: dates.length ? new Date(Math.min(...dates)) : null,
			lastAt: dates.length ? new Date(Math.max(...dates)) : null,
		};
	});
	return out.sort(
		(a, b) =>
			(b.lastAt?.getTime() ?? Number.MAX_SAFE_INTEGER) -
			(a.lastAt?.getTime() ?? Number.MAX_SAFE_INTEGER),
	);
}

/** Active series for a picker (plus one already picked, even if archived). */
export async function seriesChoices(
	user: AppUser,
	keepId?: string | null,
): Promise<{ id: string; title: string }[]> {
	requirePermission(user, "serviceplan.read");
	return db.sermonSeries.findMany({
		where: {
			OR: [{ isActive: true }, ...(keepId ? [{ id: keepId }] : [])],
		},
		orderBy: { createdAt: "desc" },
		select: { id: true, title: true },
	});
}

export type SeriesWeek = {
	planId: string;
	title: string;
	topic: string | null;
	startsAt: Date;
	typeName: string | null;
};

export type SeriesDetail = {
	id: string;
	title: string;
	description: string | null;
	imageKey: string | null;
	isActive: boolean;
	weeks: SeriesWeek[];
	/** Upcoming plans not in this series, to add in one go. */
	candidates: (SeriesWeek & { otherSeries: string | null })[];
};

export async function getSeries(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<SeriesDetail | null> {
	requirePermission(user, "serviceplan.read");
	const s = await db.sermonSeries.findUnique({
		where: { id },
		select: {
			id: true,
			title: true,
			description: true,
			imageKey: true,
			isActive: true,
		},
	});
	if (!s) return null;
	const select = {
		id: true,
		title: true,
		topic: true,
		seriesTitle: true,
		serviceType: { select: { name: true } },
		event: { select: { startsAt: true } },
	} as const;
	const [weeks, candidates] = await Promise.all([
		db.servicePlan.findMany({
			where: { ...livePlan, seriesId: id },
			orderBy: { event: { startsAt: "asc" } },
			select,
		}),
		db.servicePlan.findMany({
			where: {
				deletedAt: null,
				OR: [{ seriesId: null }, { seriesId: { not: id } }],
				event: {
					deletedAt: null,
					startsAt: { gte: new Date(now.getTime() - 86400000) },
				},
			},
			orderBy: { event: { startsAt: "asc" } },
			take: 40,
			select,
		}),
	]);
	const row = (p: (typeof weeks)[number]): SeriesWeek => ({
		planId: p.id,
		title: p.title,
		topic: p.topic,
		startsAt: p.event.startsAt,
		typeName: p.serviceType?.name ?? null,
	});
	return {
		...s,
		weeks: weeks.map(row),
		candidates: candidates.map((p) => ({
			...row(p),
			otherSeries: p.seriesTitle,
		})),
	};
}

export type PlanSeries = {
	seriesId: string | null;
	seriesTitle: string | null;
	topic: string | null;
	imageKey: string | null;
};

/** The series card on a plan (call after the plan's read check). */
export async function getPlanSeries(planId: string): Promise<PlanSeries> {
	const p = await db.servicePlan.findFirst({
		where: { id: planId, deletedAt: null },
		select: {
			seriesId: true,
			seriesTitle: true,
			topic: true,
			series: { select: { imageKey: true, title: true } },
		},
	});
	return {
		seriesId: p?.seriesId ?? null,
		seriesTitle: p?.series?.title ?? p?.seriesTitle ?? null,
		topic: p?.topic ?? null,
		imageKey: p?.series?.imageKey ?? null,
	};
}
