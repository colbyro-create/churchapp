// Reads for Heart City Present (docs/07 § 125). All need present.view.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { isStorageConfigured, signDownload } from "@/lib/storage/s3";
import { getChurchPlace } from "@/modules/calendar/queries";
import { type Backdrop, buildDeck, type Cue } from "./deck";
import { parseLyrics } from "./slides";

/** Signed backdrop links last a whole Sunday morning. */
const LINK_SECONDS = 12 * 60 * 60;

export type BackdropRow = Backdrop & {
	sizeBytes: number;
	createdAt: Date;
};

async function backdropRows(includeArchived = false): Promise<BackdropRow[]> {
	const rows = await db.presentBackdrop.findMany({
		where: includeArchived ? {} : { archivedAt: null },
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			name: true,
			kind: true,
			storageKey: true,
			sizeBytes: true,
			createdAt: true,
		},
	});
	const signed = isStorageConfigured();
	return Promise.all(
		rows.map(async (r) => ({
			id: r.id,
			name: r.name,
			kind: r.kind,
			sizeBytes: r.sizeBytes,
			createdAt: r.createdAt,
			url: signed
				? await signDownload(r.storageKey, LINK_SECONDS).catch(() => "")
				: "",
		})),
	);
}

export async function listBackdrops(user: AppUser) {
	requirePermission(user, "present.view");
	const [rows, settings] = await Promise.all([
		backdropRows(),
		db.presentSettings.findUnique({ where: { id: "main" } }),
	]);
	return {
		rows,
		defaultBackdropId: settings?.defaultBackdropId ?? null,
		storageReady: isStorageConfigured(),
	};
}

export type SongListRow = {
	id: string;
	title: string;
	author: string | null;
	defaultKey: string | null;
	ccliNumber: string | null;
	parts: number;
	uses: number;
};

export async function listSongs(
	user: AppUser,
	q?: string,
): Promise<SongListRow[]> {
	requirePermission(user, "present.view");
	const term = q?.trim();
	const rows = await db.song.findMany({
		where: {
			deletedAt: null,
			...(term
				? {
						OR: [
							{ title: { contains: term, mode: "insensitive" } },
							{ author: { contains: term, mode: "insensitive" } },
							{ ccliNumber: { contains: term } },
						],
					}
				: {}),
		},
		orderBy: { title: "asc" },
		take: 500,
		select: {
			id: true,
			title: true,
			author: true,
			defaultKey: true,
			ccliNumber: true,
			lyrics: true,
			_count: { select: { referencingItems: true } },
		},
	});
	return rows.map((r) => ({
		id: r.id,
		title: r.title,
		author: r.author,
		defaultKey: r.defaultKey,
		ccliNumber: r.ccliNumber,
		parts: parseLyrics(r.lyrics).length,
		uses: r._count.referencingItems,
	}));
}

export async function getSong(user: AppUser, id: string) {
	requirePermission(user, "present.view");
	return db.song.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			title: true,
			author: true,
			ccliNumber: true,
			defaultKey: true,
			lyrics: true,
			sequence: true,
		},
	});
}

async function planWithItems(planId: string) {
	return db.servicePlan.findFirst({
		where: { id: planId, deletedAt: null },
		select: {
			id: true,
			title: true,
			presentBackdropId: true,
			event: { select: { startsAt: true } },
			serviceType: { select: { name: true } },
			items: {
				orderBy: { orderIndex: "asc" },
				select: {
					id: true,
					itemType: true,
					title: true,
					refScripture: true,
					refSong: {
						select: {
							id: true,
							title: true,
							author: true,
							ccliNumber: true,
							lyrics: true,
							sequence: true,
							defaultKey: true,
							deletedAt: true,
						},
					},
					slides: {
						select: {
							sequence: true,
							body: true,
							translation: true,
							backdropId: true,
							stageNote: true,
							hidden: true,
						},
					},
				},
			},
		},
	});
}

export type DeckView = {
	planId: string;
	title: string;
	when: string;
	cues: Cue[];
	backdrops: Backdrop[];
	serviceBackdropId: string | null;
	planBackdropId: string | null;
	defaultBackdropId: string | null;
};

/** One service's slides — the leader Slides tab and the Present app. */
export async function getDeck(
	user: AppUser,
	planId: string,
): Promise<DeckView | null> {
	requirePermission(user, "present.view");
	const [plan, settings, rows, place] = await Promise.all([
		planWithItems(planId),
		db.presentSettings.findUnique({ where: { id: "main" } }),
		backdropRows(true),
		getChurchPlace(),
	]);
	if (!plan) return null;
	const map = new Map(rows.map((r) => [r.id, r as Backdrop]));
	const serviceBackdropId =
		plan.presentBackdropId ?? settings?.defaultBackdropId ?? null;
	const cues = buildDeck(
		plan.items.map((i) => ({
			id: i.id,
			itemType: i.itemType,
			title: i.title,
			refScripture: i.refScripture,
			song: i.refSong && !i.refSong.deletedAt ? i.refSong : null,
			present: i.slides,
		})),
		map,
		serviceBackdropId,
	);
	return {
		planId: plan.id,
		title: plan.serviceType?.name ?? plan.title,
		when: formatInCampusTz(plan.event.startsAt, place.timezone, "long"),
		cues,
		// Only backdrops this service uses — the Present app preloads them.
		backdrops: [
			...new Map(
				cues
					.map((c) => c.backdrop)
					.filter((b): b is Backdrop => !!b)
					.map((b) => [b.id, b]),
			).values(),
		],
		serviceBackdropId,
		planBackdropId: plan.presentBackdropId,
		defaultBackdropId: settings?.defaultBackdropId ?? null,
	};
}

/** Raw per-item settings for the Slides tab's edit forms. */
export async function getSlidesEditor(user: AppUser, planId: string) {
	requirePermission(user, "present.view");
	const plan = await planWithItems(planId);
	if (!plan) return null;
	const [deck, songs, backdrops] = await Promise.all([
		getDeck(user, planId),
		db.song.findMany({
			where: { deletedAt: null },
			orderBy: { title: "asc" },
			select: { id: true, title: true },
			take: 1000,
		}),
		listBackdrops(user),
	]);
	return {
		plan,
		deck: deck as DeckView,
		songs,
		backdrops,
	};
}

export type PresentPlanRow = {
	id: string;
	title: string;
	when: string;
	startsAt: Date;
	items: number;
	isPast: boolean;
};

/** Services to open in Present: today and coming up first, then recent. */
export async function listPresentPlans(
	user: AppUser,
	now = new Date(),
): Promise<PresentPlanRow[]> {
	requirePermission(user, "present.view");
	const place = await getChurchPlace();
	const dayAgo = new Date(now.getTime() - 18 * 60 * 60 * 1000);
	const select = {
		id: true,
		title: true,
		event: { select: { startsAt: true } },
		serviceType: { select: { name: true } },
		_count: { select: { items: true } },
	} as const;
	const [next, past] = await Promise.all([
		db.servicePlan.findMany({
			where: { deletedAt: null, event: { startsAt: { gte: dayAgo } } },
			orderBy: { event: { startsAt: "asc" } },
			take: 8,
			select,
		}),
		db.servicePlan.findMany({
			where: { deletedAt: null, event: { startsAt: { lt: dayAgo } } },
			orderBy: { event: { startsAt: "desc" } },
			take: 4,
			select,
		}),
	]);
	const row = (p: (typeof next)[number], isPast: boolean) => ({
		id: p.id,
		title: p.serviceType?.name ?? p.title,
		when: formatInCampusTz(p.event.startsAt, place.timezone, "long"),
		startsAt: p.event.startsAt,
		items: p._count.items,
		isPast,
	});
	return [...next.map((p) => row(p, false)), ...past.map((p) => row(p, true))];
}
