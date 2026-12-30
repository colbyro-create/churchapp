// Sermons page reads (docs/07 § 116). Sermons are public church content;
// only Continue watching (each account's own progress) needs a signed-in
// user (media.watch). Leader lists need serviceplan.update.

import "server-only";
import { cache } from "react";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { signedImageUrls } from "@/lib/storage/image-url";
import {
	MIN_STARTED_SECONDS,
	matchesSearch,
	partOrder,
	percentWatched,
	resumeAt,
	sermonTitle,
	titleKey,
	visibleIds,
} from "./sermon-rules";
import { bestThumbnails, thumbUrl } from "./thumbnail";

export type SermonCard = {
	/** The YouTube video id (pages are /my/media/<id>). */
	id: string;
	title: string;
	seriesId: string | null;
	seriesTitle: string | null;
	part: number | null;
	speaker: string | null;
	passage: string | null;
	topics: string[];
	publishedAt: Date;
	description: string;
	/** 0–100 when started and not finished; null otherwise. */
	progress: number | null;
	watched: boolean;
};

export type SeriesCard = {
	id: string;
	title: string;
	/** The church's own series art (signed link), else a YouTube picture. */
	picture: string;
	hasArt: boolean;
	count: number;
	first: Date;
	last: Date;
};

export type SermonLibrary = {
	latest: SermonCard | null;
	latestPicture: string | null;
	continueWatching: SermonCard[];
	series: SeriesCard[];
	topics: Array<{ name: string; count: number }>;
	recent: SermonCard[];
	singles: number;
	lastSyncOk: boolean;
};

const sermonSelect = {
	id: true,
	youtubeId: true,
	youtubeTitle: true,
	title: true,
	description: true,
	publishedAt: true,
	seriesId: true,
	part: true,
	speaker: true,
	passage: true,
	topics: true,
	series: { select: { id: true, title: true, imageKey: true } },
} as const;

type Row = {
	id: string;
	youtubeId: string;
	youtubeTitle: string;
	title: string | null;
	description: string;
	publishedAt: Date;
	seriesId: string | null;
	part: number | null;
	speaker: string | null;
	passage: string | null;
	topics: string[];
	series: { id: string; title: string; imageKey: string | null } | null;
};

type Progress = Map<
	string,
	{
		seconds: number;
		duration: number;
		finishedAt: Date | null;
		updatedAt: Date;
	}
>;

function toCard(r: Row, progress?: Progress): SermonCard {
	const p = progress?.get(r.id);
	const started = p && !p.finishedAt && p.seconds >= MIN_STARTED_SECONDS;
	return {
		id: r.youtubeId,
		title: sermonTitle(r),
		seriesId: r.seriesId,
		seriesTitle: r.series?.title ?? null,
		part: r.part,
		speaker: r.speaker,
		passage: r.passage,
		topics: r.topics,
		publishedAt: r.publishedAt,
		description: r.description,
		progress: started ? percentWatched(p.seconds, p.duration) : null,
		watched: Boolean(p?.finishedAt),
	};
}

/** Every message that may show (not hidden), newest first, + settings. */
const loadAll = cache(async () => {
	const [rows, settings] = await Promise.all([
		db.sermon.findMany({
			where: { kind: "message", hidden: false },
			orderBy: { publishedAt: "desc" },
			select: sermonSelect,
		}),
		db.mediaSettings.findUnique({ where: { id: 1 } }),
	]);
	const shown = visibleIds(rows, settings?.seriesShown ?? 4);
	return {
		all: rows as Row[],
		visible: (rows as Row[]).filter((r) => shown.has(r.id)),
		lastSyncOk: settings?.lastSyncOk ?? true,
	};
});

async function progressFor(
	user: AppUser | null,
	sermonIds: string[],
): Promise<Progress> {
	if (!user || !can(user, "media.watch") || !sermonIds.length) {
		return new Map();
	}
	const rows = await db.sermonProgress.findMany({
		where: { userId: user.id, sermonId: { in: sermonIds } },
		select: {
			sermonId: true,
			seconds: true,
			duration: true,
			finishedAt: true,
			updatedAt: true,
		},
	});
	return new Map(rows.map((r) => [r.sermonId, r]));
}

/** Series art when there is some, else the sharpest picture of part 1. */
async function seriesCards(rows: Row[]): Promise<SeriesCard[]> {
	const groups = new Map<string, Row[]>();
	for (const r of rows) {
		if (!r.seriesId) continue;
		groups.set(r.seriesId, [...(groups.get(r.seriesId) ?? []), r]);
	}
	const list = [...groups.values()];
	const art = await signedImageUrls(list.map((g) => g[0].series?.imageKey));
	const firsts = list.map((g) => partOrder(g)[0]);
	const pics = await bestThumbnails(
		firsts.map((f) => f.youtubeId),
		"maxresdefault",
	);
	return list.map((g, i) => {
		const s = g[0].series;
		const times = g.map((r) => r.publishedAt.getTime());
		const own = s?.imageKey ? art.get(s.imageKey) : undefined;
		const yt = firsts[i].youtubeId;
		return {
			id: g[0].seriesId as string,
			title: s?.title ?? "Series",
			picture: own ?? pics.get(yt) ?? thumbUrl(yt, "hqdefault"),
			hasArt: Boolean(own),
			count: g.length,
			first: new Date(Math.min(...times)),
			last: new Date(Math.max(...times)),
		};
	});
}

/** The members Sermons page (Option A). */
export async function getSermonLibrary(
	user: AppUser | null,
): Promise<SermonLibrary> {
	const { visible, lastSyncOk } = await loadAll();
	const progress = await progressFor(
		user,
		visible.map((r) => r.id),
	);
	const cards = visible.map((r) => toCard(r, progress));
	const latest = cards[0] ?? null;
	const byId = new Map(visible.map((r, i) => [r.id, cards[i]]));
	const continueWatching = [...progress.entries()]
		.filter(([, p]) => !p.finishedAt && p.seconds >= MIN_STARTED_SECONDS)
		.sort((a, b) => b[1].updatedAt.getTime() - a[1].updatedAt.getTime())
		.map(([id]) => byId.get(id))
		.filter((c): c is SermonCard => Boolean(c))
		.slice(0, 10);
	const topicCount = new Map<string, { name: string; count: number }>();
	for (const c of cards) {
		for (const t of c.topics) {
			const k = t.toLowerCase();
			const hit = topicCount.get(k) ?? { name: t, count: 0 };
			hit.count++;
			topicCount.set(k, hit);
		}
	}
	const [series, latestPics] = await Promise.all([
		seriesCards(visible),
		latest ? bestThumbnails([latest.id], "maxresdefault") : new Map(),
	]);
	return {
		latest,
		latestPicture: latest ? (latestPics.get(latest.id) ?? null) : null,
		continueWatching,
		series,
		topics: [...topicCount.values()].sort(
			(a, b) => b.count - a.count || a.name.localeCompare(b.name),
		),
		recent: cards.slice(1, 9),
		singles: cards.filter((c) => !c.seriesId).length,
		lastSyncOk,
	};
}

export type SermonDetail = {
	sermon: SermonCard;
	/** Database id (for saving progress). */
	sermonId: string;
	startAt: number;
	series: { id: string; title: string } | null;
	/** The series in order, or other single messages (newest first). */
	more: SermonCard[];
	next: SermonCard | null;
};

/**
 * One message by its YouTube id. Old links to a second upload of the same
 * message open the kept copy. Hidden messages, livestreams and Shorts 404.
 */
export async function getSermonDetail(
	user: AppUser | null,
	youtubeId: string,
): Promise<SermonDetail | null> {
	const found = await db.sermon.findUnique({
		where: { youtubeId },
		select: { id: true, kind: true, hidden: true, youtubeTitle: true },
	});
	if (!found || found.hidden) return null;
	const { all, visible } = await loadAll();
	let row = all.find((r) => r.id === found.id);
	if (!row && found.kind === "duplicate") {
		const key = titleKey(found.youtubeTitle);
		row = all.find((r) => titleKey(r.youtubeTitle) === key);
	}
	if (!row) return null;
	const siblings = row.seriesId
		? partOrder(all.filter((r) => r.seriesId === row.seriesId))
		: visible.filter((r) => !r.seriesId).slice(0, 8);
	const progress = await progressFor(user, [
		row.id,
		...siblings.map((s) => s.id),
	]);
	const mine = progress.get(row.id) ?? null;
	const idx = siblings.findIndex((s) => s.id === row.id);
	const next =
		row.seriesId && idx >= 0 && idx < siblings.length - 1
			? toCard(siblings[idx + 1], progress)
			: null;
	return {
		sermon: toCard(row, progress),
		sermonId: row.id,
		startAt: resumeAt(mine),
		series: row.series ? { id: row.series.id, title: row.series.title } : null,
		more: siblings.map((s) => toCard(s, progress)),
		next,
	};
}

export type SeriesDetail = {
	id: string;
	title: string;
	description: string | null;
	picture: string;
	hasArt: boolean;
	parts: SermonCard[];
	/** First unwatched part (or part 1). */
	resume: SermonCard | null;
};

export async function getSeriesDetail(
	user: AppUser | null,
	seriesId: string,
): Promise<SeriesDetail | null> {
	const { all } = await loadAll();
	const rows = partOrder(all.filter((r) => r.seriesId === seriesId));
	if (!rows.length) return null;
	const [card] = await seriesCards(rows);
	const series = await db.sermonSeries.findUnique({
		where: { id: seriesId },
		select: { description: true },
	});
	const progress = await progressFor(
		user,
		rows.map((r) => r.id),
	);
	const parts = rows.map((r) => toCard(r, progress));
	return {
		id: seriesId,
		title: card.title,
		description: series?.description ?? null,
		picture: card.picture,
		hasArt: card.hasArt,
		parts,
		resume: parts.find((p) => !p.watched) ?? parts[0] ?? null,
	};
}

/** Messages with a topic (among the ones the app shows). */
export async function getTopicSermons(
	user: AppUser | null,
	topic: string,
): Promise<{ name: string; sermons: SermonCard[] } | null> {
	const { visible } = await loadAll();
	const k = topic.toLowerCase();
	const rows = visible.filter((r) =>
		r.topics.some((t) => t.toLowerCase() === k),
	);
	if (!rows.length) return null;
	const progress = await progressFor(
		user,
		rows.map((r) => r.id),
	);
	const name = rows[0].topics.find((t) => t.toLowerCase() === k) ?? topic;
	return { name, sermons: rows.map((r) => toCard(r, progress)) };
}

export async function searchSermons(
	user: AppUser | null,
	q: string,
): Promise<SermonCard[]> {
	const { all } = await loadAll();
	const rows = all
		.filter((r) =>
			matchesSearch(
				{
					title: sermonTitle(r),
					series: r.series?.title ?? null,
					speaker: r.speaker,
					passage: r.passage,
					topics: r.topics,
				},
				q,
			),
		)
		.slice(0, 40);
	const progress = await progressFor(
		user,
		rows.map((r) => r.id),
	);
	return rows.map((r) => toCard(r, progress));
}

/** The newest message, for Home and the Invite page. */
export async function getLatestSermon(): Promise<SermonCard | null> {
	const { visible } = await loadAll();
	return visible[0] ? toCard(visible[0]) : null;
}

/** Recent messages for pickers (e.g. attaching a sermon to a message). */
export async function recentSermons(limit = 20): Promise<SermonCard[]> {
	const { all } = await loadAll();
	return all.slice(0, limit).map((r) => toCard(r));
}

// ─── Leader app ────────────────────────────────────────────────────────────

export type LeaderSermonRow = {
	id: string;
	youtubeId: string;
	title: string;
	youtubeTitle: string;
	kind: "message" | "livestream" | "short" | "duplicate";
	hidden: boolean;
	shown: boolean;
	seriesTitle: string | null;
	part: number | null;
	speaker: string | null;
	publishedAt: Date;
};

export type LeaderSermonList = {
	rows: LeaderSermonRow[];
	seriesShown: number;
	lastSyncAt: Date | null;
	lastSyncOk: boolean;
};

export async function listSermonsForLeader(
	user: AppUser,
): Promise<LeaderSermonList> {
	requirePermission(user, "serviceplan.update");
	const [rows, settings, { visible }] = await Promise.all([
		db.sermon.findMany({
			// Livestreams and Shorts aren't sermons: never listed.
			where: { kind: { notIn: ["livestream", "short"] } },
			orderBy: { publishedAt: "desc" },
			take: 300,
			select: {
				id: true,
				youtubeId: true,
				youtubeTitle: true,
				title: true,
				kind: true,
				hidden: true,
				part: true,
				speaker: true,
				publishedAt: true,
				series: { select: { title: true } },
			},
		}),
		db.mediaSettings.findUnique({ where: { id: 1 } }),
		loadAll(),
	]);
	const shown = new Set(visible.map((v) => v.id));
	return {
		rows: rows.map((r) => ({
			id: r.id,
			youtubeId: r.youtubeId,
			title: sermonTitle(r),
			youtubeTitle: r.youtubeTitle,
			kind: r.kind,
			hidden: r.hidden,
			shown: shown.has(r.id),
			seriesTitle: r.series?.title ?? null,
			part: r.part,
			speaker: r.speaker,
			publishedAt: r.publishedAt,
		})),
		seriesShown: settings?.seriesShown ?? 4,
		lastSyncAt: settings?.lastSyncAt ?? null,
		lastSyncOk: settings?.lastSyncOk ?? true,
	};
}

export type LeaderSermonEdit = {
	id: string;
	youtubeId: string;
	youtubeTitle: string;
	title: string | null;
	kind: "message" | "livestream" | "short" | "duplicate";
	hidden: boolean;
	seriesId: string | null;
	part: number | null;
	speaker: string | null;
	passage: string | null;
	topics: string[];
	publishedAt: Date;
	seriesChoices: Array<{ id: string; title: string }>;
	speakerChoices: string[];
	topicChoices: string[];
};

export async function getSermonForLeader(
	user: AppUser,
	id: string,
): Promise<LeaderSermonEdit | null> {
	requirePermission(user, "serviceplan.update");
	const s = await db.sermon.findUnique({ where: { id } });
	if (!s) return null;
	const [series, others] = await Promise.all([
		db.sermonSeries.findMany({
			where: { OR: [{ isActive: true }, { id: s.seriesId ?? "" }] },
			orderBy: { createdAt: "desc" },
			select: { id: true, title: true },
		}),
		db.sermon.findMany({
			where: { kind: "message" },
			orderBy: { publishedAt: "desc" },
			take: 200,
			select: { speaker: true, topics: true },
		}),
	]);
	const uniq = (xs: string[]) => {
		const seen = new Map<string, string>();
		for (const x of xs) {
			const k = x.toLowerCase();
			if (!seen.has(k)) seen.set(k, x);
		}
		return [...seen.values()];
	};
	return {
		id: s.id,
		youtubeId: s.youtubeId,
		youtubeTitle: s.youtubeTitle,
		title: s.title,
		kind: s.kind,
		hidden: s.hidden,
		seriesId: s.seriesId,
		part: s.part,
		speaker: s.speaker,
		passage: s.passage,
		topics: s.topics,
		publishedAt: s.publishedAt,
		seriesChoices: series,
		speakerChoices: uniq(
			others.map((o) => o.speaker).filter((x): x is string => Boolean(x)),
		).slice(0, 12),
		topicChoices: uniq(others.flatMap((o) => o.topics)).slice(0, 30),
	};
}
