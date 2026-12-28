// Reads for Heart City Present (docs/07 § 125). All need present.view.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { isStorageConfigured, signDownload } from "@/lib/storage/s3";
import { getChurchPlace } from "@/modules/calendar/queries";
import { type Backdrop, buildDeck, type Cue } from "./deck";
import { ensureMediaFolders } from "./folders";
import {
	activeAnnouncements,
	BACKDROPS_FOLDER,
	churchToday,
	dateOnly,
	type FolderKind,
	maxUploadBytes,
} from "./library-rules";
import { type Macro, normalizeMacros } from "./macros";
import { type MidiSettings, normalizeMidi } from "./midi";
import { QUICK_SHOW_ID, QUICK_TITLE_DEFAULT } from "./quick";
import { normalizeScreens, type ScreensData } from "./screens";
import { normalizeSermon } from "./sermon";
import { parseLyrics } from "./slides";
import { normalizeThemes, type Themes } from "./themes";

/** Signed backdrop links last a whole Sunday morning. */
const LINK_SECONDS = 12 * 60 * 60;

export type BackdropRow = Backdrop & {
	archivedAt: Date | null;
	sizeBytes: number;
	createdAt: Date;
	folderId: string | null;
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
			folderId: true,
			archivedAt: true,
			folder: { select: { kind: true } },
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
			folderId: r.folderId,
			archivedAt: r.archivedAt,
			folderKind: (r.folder?.kind ?? null) as FolderKind | null,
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
		/** Pictures/videos for behind the words: the Backdrops folder. */
		backdrops: rows.filter(
			(r) => !r.folderId || r.folderId === BACKDROPS_FOLDER,
		),
		defaultBackdropId: settings?.defaultBackdropId ?? null,
		storageReady: isStorageConfigured(),
	};
}

export type FolderRow = {
	id: string;
	name: string;
	kind: FolderKind;
	count: number;
};

export type AnnouncementRow = {
	id: string;
	mediaId: string;
	showUntil: string | null;
	ended: boolean;
	media: BackdropRow;
};

/** The whole media library (docs/07 § 126): folders, files, the loop. */
export async function getMediaLibrary(user: AppUser, now = new Date()) {
	requirePermission(user, "present.view");
	await ensureMediaFolders();
	const [folders, rows, loop, settings, place] = await Promise.all([
		db.presentMediaFolder.findMany({
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true, kind: true },
		}),
		backdropRows(),
		db.presentAnnouncement.findMany({
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			select: { id: true, mediaId: true, sortOrder: true, showUntil: true },
		}),
		db.presentSettings.findUnique({ where: { id: "main" } }),
		getChurchPlace(),
	]);
	const byId = new Map(rows.map((r) => [r.id, r]));
	const today = churchToday(now, place.timezone);
	const live = new Set(activeAnnouncements(loop, today).map((a) => a.id));
	const announcements: AnnouncementRow[] = loop.flatMap((a) => {
		const media = byId.get(a.mediaId);
		return media
			? [
					{
						id: a.id,
						mediaId: a.mediaId,
						showUntil: a.showUntil ? dateOnly(a.showUntil) : null,
						ended: !live.has(a.id),
						media,
					},
				]
			: [];
	});
	return {
		folders: folders.map((f) => ({
			...f,
			count: rows.filter((r) => r.folderId === f.id).length,
		})) as FolderRow[],
		rows,
		announcements,
		announceSeconds: settings?.announceSeconds ?? 8,
		defaultBackdropId: settings?.defaultBackdropId ?? null,
		storageReady: isStorageConfigured(),
		maxMb: Math.round(
			maxUploadBytes(process.env.PRESENT_MAX_UPLOAD_MB) / 1024 / 1024,
		),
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
							mediaId: true,
							announcements: true,
							sermon: true,
							advanceSeconds: true,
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
	/** Media library folders + files for the Present app's left panel. */
	library: { id: string; name: string; kind: FolderKind; items: Backdrop[] }[];
	/** Announcements still running today, in order. */
	announcements: Backdrop[];
	loopSeconds: number;
	/** docs/07 § 127 */
	startsAt: string;
	themes: Themes;
	ccliLicense: string | null;
	/** docs/07 § 132 */
	screens: ScreensData;
	macros: Macro[];
	/** docs/07 § 133 */
	midi: MidiSettings;
};

/** One service's slides — the leader Slides tab and the Present app. */
export async function getDeck(
	user: AppUser,
	planId: string,
): Promise<DeckView | null> {
	requirePermission(user, "present.view");
	await ensureMediaFolders();
	const [plan, settings, rows, place, folders, loop] = await Promise.all([
		planWithItems(planId),
		db.presentSettings.findUnique({ where: { id: "main" } }),
		backdropRows(true),
		getChurchPlace(),
		db.presentMediaFolder.findMany({
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true, kind: true },
		}),
		db.presentAnnouncement.findMany({
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			select: { mediaId: true, sortOrder: true, showUntil: true },
		}),
	]);
	if (!plan) return null;
	const map = new Map(rows.map((r) => [r.id, r as Backdrop]));
	const serviceBackdropId =
		plan.presentBackdropId ?? settings?.defaultBackdropId ?? null;
	const ccliLicense = settings?.ccliLicense ?? null;
	const built = buildDeck(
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
	// Songs show the church's CCLI licence on their first slide.
	const cues = ccliLicense
		? built.map((c) =>
				c.credit
					? { ...c, credit: `${c.credit} · CCLI License #${ccliLicense}` }
					: c,
			)
		: built;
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
		library: folders.map((f) => ({
			id: f.id,
			name: f.name,
			kind: f.kind as FolderKind,
			items: rows.filter((r) => !r.archivedAt && r.folderId === f.id),
		})),
		announcements: activeAnnouncements(
			loop,
			churchToday(new Date(), place.timezone),
		).flatMap((a) => {
			const m = map.get(a.mediaId);
			return m ? [m] : [];
		}),
		loopSeconds: settings?.announceSeconds ?? 8,
		startsAt: plan.event.startsAt.toISOString(),
		themes: normalizeThemes(settings?.themes ?? null),
		screens: normalizeScreens(settings?.screens ?? null),
		macros: normalizeMacros(settings?.macros ?? null),
		midi: normalizeMidi(settings?.midi ?? null),
		ccliLicense,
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
			// Pages show the next 4 with "Show all" (docs/07 § 129).
			take: 60,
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

/** The quick show's name (docs/07 § 129). */
export async function getQuickTitle(user: AppUser): Promise<string> {
	requirePermission(user, "present.view");
	const s = await db.presentSettings.findUnique({
		where: { id: "main" },
		select: { quickTitle: true },
	});
	return s?.quickTitle ?? QUICK_TITLE_DEFAULT;
}

/**
 * The always-there quick show (docs/07 § 129): no service plan, no slides of
 * its own — just the media library, announcements loop, tools and Bible
 * look-up, for events with no plan or a last-minute need.
 */
export async function getQuickDeck(user: AppUser): Promise<DeckView> {
	requirePermission(user, "present.view");
	await ensureMediaFolders();
	const [settings, rows, place, folders, loop] = await Promise.all([
		db.presentSettings.findUnique({ where: { id: "main" } }),
		backdropRows(true),
		getChurchPlace(),
		db.presentMediaFolder.findMany({
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true, kind: true },
		}),
		db.presentAnnouncement.findMany({
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			select: { mediaId: true, sortOrder: true, showUntil: true },
		}),
	]);
	const map = new Map(rows.map((r) => [r.id, r as Backdrop]));
	return {
		planId: QUICK_SHOW_ID,
		title: settings?.quickTitle ?? QUICK_TITLE_DEFAULT,
		when: "Anytime — no service plan needed",
		cues: [],
		backdrops: [],
		serviceBackdropId: settings?.defaultBackdropId ?? null,
		planBackdropId: null,
		defaultBackdropId: settings?.defaultBackdropId ?? null,
		library: folders.map((f) => ({
			id: f.id,
			name: f.name,
			kind: f.kind as FolderKind,
			items: rows.filter((r) => !r.archivedAt && r.folderId === f.id),
		})),
		announcements: activeAnnouncements(
			loop,
			churchToday(new Date(), place.timezone),
		).flatMap((a) => {
			const m = map.get(a.mediaId);
			return m ? [m] : [];
		}),
		loopSeconds: settings?.announceSeconds ?? 8,
		startsAt: new Date().toISOString(),
		themes: normalizeThemes(settings?.themes ?? null),
		screens: normalizeScreens(settings?.screens ?? null),
		macros: normalizeMacros(settings?.macros ?? null),
		midi: normalizeMidi(settings?.midi ?? null),
		ccliLicense: settings?.ccliLicense ?? null,
	};
}

/** Slide looks + CCLI licence for /slides/looks (docs/07 § 127). */
export async function getPresentLooks(user: AppUser) {
	requirePermission(user, "present.view");
	const s = await db.presentSettings.findUnique({
		where: { id: "main" },
		select: { themes: true, ccliLicense: true },
	});
	return {
		themes: normalizeThemes(s?.themes ?? null),
		ccliLicense: s?.ccliLicense ?? null,
	};
}

/** One item's sermon notes for the notes editor (docs/07 § 127). */
export async function getSermonEditor(
	user: AppUser,
	planId: string,
	itemId: string,
) {
	requirePermission(user, "present.edit");
	const item = await db.servicePlanItem.findFirst({
		where: { id: itemId, planId, plan: { deletedAt: null } },
		select: {
			id: true,
			title: true,
			itemType: true,
			refScripture: true,
			slides: { select: { sermon: true } },
			plan: { select: { id: true, title: true } },
		},
	});
	if (!item || item.itemType === "song" || item.itemType === "header")
		return null;
	return {
		id: item.id,
		title: item.title,
		planId: item.plan.id,
		refScripture: item.refScripture,
		sermon: normalizeSermon(item.slides?.sermon ?? null),
	};
}

export type EditorItem = {
	id: string;
	itemType: string;
	title: string;
	refScripture: string | null;
	song: {
		id: string;
		title: string;
		lyrics: string | null;
		sequence: string | null;
	} | null;
	slides: {
		sequence: string | null;
		body: string | null;
		translation: string | null;
		backdropId: string | null;
		stageNote: string | null;
		hidden: boolean;
		mediaId: string | null;
		announcements: boolean;
		advanceSeconds: number | null;
		hasSermon: boolean;
	};
};

/**
 * What the operator's in-place editor needs (docs/07 § 128): each item's
 * saved slide settings and its song's words, the song list and backdrops.
 * Editors only; `canOrder` = may add and move items in the plan.
 */
export async function getOperatorEditor(user: AppUser, planId: string) {
	if (!can(user, "present.edit")) return null;
	const plan = await planWithItems(planId);
	if (!plan) return null;
	const [songs, backdrops] = await Promise.all([
		db.song.findMany({
			where: { deletedAt: null },
			orderBy: { title: "asc" },
			select: { id: true, title: true },
			take: 1000,
		}),
		listBackdrops(user),
	]);
	const items: EditorItem[] = plan.items.map((i) => ({
		id: i.id,
		itemType: i.itemType,
		title: i.title,
		refScripture: i.refScripture,
		song:
			i.refSong && !i.refSong.deletedAt
				? {
						id: i.refSong.id,
						title: i.refSong.title,
						lyrics: i.refSong.lyrics,
						sequence: i.refSong.sequence,
					}
				: null,
		slides: {
			sequence: i.slides?.sequence ?? null,
			body: i.slides?.body ?? null,
			translation: i.slides?.translation ?? null,
			backdropId: i.slides?.backdropId ?? null,
			stageNote: i.slides?.stageNote ?? null,
			hidden: i.slides?.hidden ?? false,
			mediaId: i.slides?.mediaId ?? null,
			announcements: i.slides?.announcements ?? false,
			advanceSeconds: i.slides?.advanceSeconds ?? null,
			hasSermon: !!i.slides?.sermon,
		},
	}));
	return {
		items,
		songs,
		backdrops: backdrops.backdrops.map((b) => ({
			id: b.id,
			name: b.name,
			kind: b.kind,
			url: b.url,
		})),
		canOrder: can(user, "serviceplan.edit_order"),
		esv: !!process.env.ESV_API_KEY,
	};
}
export type EditorData = NonNullable<
	Awaited<ReturnType<typeof getOperatorEditor>>
>;

/** Screens, setups and Show buttons for /slides/screens + /slides/buttons. */
export async function getPresentShowSettings(user: AppUser) {
	requirePermission(user, "present.view");
	const s = await db.presentSettings.findUnique({
		where: { id: "main" },
		select: { screens: true, macros: true, midi: true },
	});
	return {
		screens: normalizeScreens(s?.screens ?? null),
		macros: normalizeMacros(s?.macros ?? null),
		midi: normalizeMidi(s?.midi ?? null),
	};
}
