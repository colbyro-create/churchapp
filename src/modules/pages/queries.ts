// Announcements & pages (docs/07 § 110): reads.
import "server-only";
import type { Visibility } from "@prisma/client";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const pageSelect = {
	id: true,
	slug: true,
	title: true,
	summary: true,
	body: true,
	imageKey: true,
	buttonLabel: true,
	buttonUrl: true,
	visibility: true,
	onHome: true,
	homeFrom: true,
	homeUntil: true,
	sortOrder: true,
	updatedAt: true,
} as const;

export type ChurchPageRow = {
	id: string;
	slug: string;
	title: string;
	summary: string | null;
	body: string;
	imageKey: string | null;
	buttonLabel: string | null;
	buttonUrl: string | null;
	visibility: Visibility;
	onHome: boolean;
	homeFrom: Date | null;
	homeUntil: Date | null;
	sortOrder: number;
	updatedAt: Date;
};

const order = [{ sortOrder: "asc" as const }, { updatedAt: "desc" as const }];

/** Leader list: every page, with views in the last 30 days when allowed. */
export async function listPagesForStaff(
	user: AppUser,
	now = new Date(),
): Promise<(ChurchPageRow & { views30: number | null })[]> {
	requirePermission(user, "pages.manage");
	const rows = await db.churchPage.findMany({
		where: { deletedAt: null },
		orderBy: order,
		select: pageSelect,
	});
	let views = new Map<string, number>();
	if (can(user, "views.read") && rows.length) {
		const since = new Date(now.getTime() - 30 * 86_400_000)
			.toISOString()
			.slice(0, 10);
		const counts = await db.pageViewDay.groupBy({
			by: ["key"],
			where: {
				key: { in: rows.map((r) => `page:${r.id}`) },
				day: { gte: since },
			},
			_sum: { views: true },
		});
		views = new Map(counts.map((c) => [c.key.slice(5), c._sum.views ?? 0]));
	}
	return rows.map((r) => ({
		...r,
		views30: can(user, "views.read") ? (views.get(r.id) ?? 0) : null,
	}));
}

export async function getPageForEdit(
	user: AppUser,
	id: string,
): Promise<ChurchPageRow | null> {
	requirePermission(user, "pages.manage");
	return db.churchPage.findFirst({
		where: { id, deletedAt: null },
		select: pageSelect,
	});
}

/** Public pages for the members app list, in order. */
export async function listPublicPages(): Promise<ChurchPageRow[]> {
	return db.churchPage.findMany({
		where: { deletedAt: null, visibility: "public" },
		orderBy: order,
		select: pageSelect,
	});
}

/** Announcements on the members app Home right now. */
export async function listHomeAnnouncements(
	now = new Date(),
	take = 6,
): Promise<ChurchPageRow[]> {
	return db.churchPage.findMany({
		where: {
			deletedAt: null,
			visibility: "public",
			onHome: true,
			AND: [
				{ OR: [{ homeFrom: null }, { homeFrom: { lte: now } }] },
				{ OR: [{ homeUntil: null }, { homeUntil: { gte: now } }] },
			],
		},
		orderBy: order,
		take,
		select: pageSelect,
	});
}

/**
 * A page by its web address. Public and Link only open for anyone;
 * Private only for people who write pages (`preview`).
 */
export async function getPageBySlug(
	slug: string,
	opts: { preview?: boolean } = {},
): Promise<ChurchPageRow | null> {
	if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
	const p = await db.churchPage.findFirst({
		where: { slug, deletedAt: null },
		select: pageSelect,
	});
	if (!p) return null;
	if (p.visibility === "private" && !opts.preview) return null;
	return p;
}
