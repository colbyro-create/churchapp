// Sermons page rules (docs/07 § 116). Pure; unit-tested.
// What the YouTube sync keeps (messages only — never livestreams or Shorts),
// which uploads are the same message twice, which series the members app
// shows (the newest few), and Continue watching progress.

import { displayTitle, isFullService } from "./library";

export type SermonKindName = "message" | "livestream" | "short" | "duplicate";

/** What a new upload is. Livestream replays and Shorts never show. */
export function classifyVideo(v: {
	title: string;
	short?: boolean;
}): SermonKindName {
	if (v.short || /#shorts?\b/i.test(v.title)) return "short";
	if (isFullService(v.title) || /\blive\s*(?:service|\|)/i.test(v.title)) {
		return "livestream";
	}
	return "message";
}

/** "The Table | Pt 5 " and "the table | pt 5" are the same message. */
export function titleKey(title: string): string {
	return title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
}

/** "Culture setters" and "Culture Setters" are the same series. */
export const seriesKey = titleKey;

/** Uploads of the same message within two weeks of each other. */
export const DUPLICATE_DAYS = 14;

export function isSameMessage(
	a: { title: string; publishedAt: Date },
	b: { title: string; publishedAt: Date },
): boolean {
	return (
		titleKey(a.title) === titleKey(b.title) &&
		Math.abs(a.publishedAt.getTime() - b.publishedAt.getTime()) <=
			DUPLICATE_DAYS * 86_400_000
	);
}

/** The title shown in the app: the leader's own, else the tidied YouTube one. */
export function sermonTitle(s: {
	title: string | null;
	youtubeTitle: string;
}): string {
	return s.title?.trim() || displayTitle(s.youtubeTitle);
}

export const SERIES_SHOWN_CHOICES = [2, 3, 4, 6, 8, 12, 0] as const;

export type WindowItem = {
	id: string;
	seriesId: string | null;
	publishedAt: Date;
};

/**
 * The members app shows the newest `seriesShown` series (0 = all), plus the
 * single messages from the same stretch of time. Returns the ids to show.
 */
export function visibleIds(
	items: WindowItem[],
	seriesShown: number,
): Set<string> {
	if (seriesShown <= 0) return new Set(items.map((i) => i.id));
	const sorted = items
		.slice()
		.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
	const picked = new Set<string>();
	for (const i of sorted) {
		if (i.seriesId && !picked.has(i.seriesId)) {
			if (picked.size >= seriesShown) continue;
			picked.add(i.seriesId);
		}
	}
	const inPicked = sorted.filter((i) => i.seriesId && picked.has(i.seriesId));
	// No series at all yet: show the newest dozen messages.
	if (!inPicked.length) return new Set(sorted.slice(0, 12).map((i) => i.id));
	const cutoff = Math.min(...inPicked.map((i) => i.publishedAt.getTime()));
	return new Set(
		sorted
			.filter((i) =>
				i.seriesId ? picked.has(i.seriesId) : i.publishedAt.getTime() >= cutoff,
			)
			.map((i) => i.id),
	);
}

/** Parts in order: by part number, then by date. */
export function partOrder<T extends { part: number | null; publishedAt: Date }>(
	list: T[],
): T[] {
	return list.slice().sort((a, b) => {
		if (a.part != null && b.part != null && a.part !== b.part) {
			return a.part - b.part;
		}
		return a.publishedAt.getTime() - b.publishedAt.getTime();
	});
}

// ─── Continue watching ─────────────────────────────────────────────────────

/** Less than this and it doesn't count as started. */
export const MIN_STARTED_SECONDS = 30;

/** Watched to (nearly) the end. */
export function isFinished(seconds: number, duration: number): boolean {
	if (duration <= 0) return false;
	return seconds >= duration - 90 || seconds / duration >= 0.95;
}

/** Where to start playing again (a few seconds back), or 0. */
export function resumeAt(
	p: {
		seconds: number;
		finishedAt: Date | null;
	} | null,
): number {
	if (!p || p.finishedAt || p.seconds < MIN_STARTED_SECONDS) return 0;
	return Math.max(0, Math.floor(p.seconds) - 5);
}

/** 0–100 for the little progress bar. */
export function percentWatched(seconds: number, duration: number): number {
	if (duration <= 0) return 0;
	return Math.max(2, Math.min(100, Math.round((seconds / duration) * 100)));
}

// ─── Leader edits ──────────────────────────────────────────────────────────

export const MAX_TOPICS = 8;
export const MAX_TOPIC_LENGTH = 30;

/** "faith, Family ,faith" → ["Faith", "Family"]. */
export function cleanTopics(input: string | string[]): string[] {
	const parts = (Array.isArray(input) ? input : input.split(","))
		.map((t) => t.replace(/\s+/g, " ").trim().slice(0, MAX_TOPIC_LENGTH))
		.filter(Boolean);
	const seen = new Set<string>();
	const out: string[] = [];
	for (const t of parts) {
		const k = t.toLowerCase();
		if (seen.has(k)) continue;
		seen.add(k);
		out.push(t[0].toUpperCase() + t.slice(1));
		if (out.length >= MAX_TOPICS) break;
	}
	return out;
}

/** Does this sermon match every word of the search `q`? */
export function matchesSearch(
	s: {
		title: string;
		series: string | null;
		speaker: string | null;
		passage: string | null;
		topics: string[];
	},
	q: string,
): boolean {
	const words = titleKey(q).split(" ").filter(Boolean);
	if (!words.length) return false;
	const hay = titleKey(
		[s.title, s.series, s.speaker, s.passage, ...s.topics]
			.filter(Boolean)
			.join(" "),
	);
	return words.every((w) => hay.includes(w));
}
