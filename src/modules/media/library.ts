// Sermons page as a series library (docs/07 § 99). Pure; unit-tested.
// Turns the channel's recent videos into: the latest message, each series
// (parts in order), stand-alone messages, and full Sunday services (the
// livestream replays).

import { addDays, weekday, type Ymd } from "@/modules/calendar/grid";
import { seriesOf, type Video } from "./youtube";

/** Special collections that aren't a named series. */
export const SINGLES_SLUG = "messages";
export const SERVICES_SLUG = "services";

export type Series = {
	slug: string;
	name: string;
	/** Parts in order: part 1 first. */
	videos: Video[];
	/** Video whose picture is the cover (part 1 where we have it). */
	coverId: string;
	first: Date;
	last: Date;
};

export type Library = {
	latest: Video | null;
	series: Series[];
	singles: Video[];
	services: Video[];
};

/** "Heart City Live | 10AM" and similar livestream replays. */
export function isFullService(title: string): boolean {
	return (
		/^\s*heart city live\b/i.test(title) || /\blive ?stream\b/i.test(title)
	);
}

/** "pt 5", "Part 5", "pt. 5" → 5. */
export function partNumber(title: string): number | null {
	const m = /\b(?:pt|part)\.?\s*(\d{1,3})\b/i.exec(title);
	return m ? Number(m[1]) : null;
}

const capitalise = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Tidy a YouTube title for the app:
 * "The Table | pt 5" → "The Table, pt 5";
 * "Culture setters pt 10 | Excellence" → "Culture Setters, pt 10: Excellence";
 * "Heart City Live | 10AM" → "Heart City Live, 10AM".
 */
export function displayTitle(title: string): string {
	const t = title.replace(/\s+/g, " ").trim();
	const m =
		/^(.+?)[\s|:,–—-]*\b(?:pt|part)\.?\s*(\d{1,3})\b[\s|:,–—-]*(.*)$/i.exec(t);
	if (m) {
		const name = capitalise(m[1].trim());
		const sub = m[3].trim();
		return `${name}, pt ${Number(m[2])}${sub ? `: ${sub}` : ""}`;
	}
	return t
		.split("|")
		.map((s) => s.trim())
		.filter(Boolean)
		.join(", ");
}

export function slugify(name: string): string {
	return (
		name
			.toLowerCase()
			.normalize("NFKD")
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 60) || "series"
	);
}

const newestFirst = (a: Video, b: Video) =>
	b.publishedAt.getTime() - a.publishedAt.getTime();

/** Build the library from deduped videos (any order). */
export function buildLibrary(videos: Video[]): Library {
	const sorted = videos.slice().sort(newestFirst);
	const services: Video[] = [];
	const singles: Video[] = [];
	const byName = new Map<string, Video[]>();
	for (const v of sorted) {
		if (isFullService(v.title)) {
			services.push(v);
			continue;
		}
		const name = v.series ?? seriesOf(v.title);
		if (!name) {
			singles.push(v);
			continue;
		}
		byName.set(name, [...(byName.get(name) ?? []), v]);
	}
	const taken = new Set<string>([SINGLES_SLUG, SERVICES_SLUG]);
	const series: Series[] = [];
	// Map keeps first-seen order = newest message first.
	for (const [name, list] of byName) {
		const parts = list.slice().sort((a, b) => {
			const pa = partNumber(a.title);
			const pb = partNumber(b.title);
			if (pa != null && pb != null && pa !== pb) return pa - pb;
			return a.publishedAt.getTime() - b.publishedAt.getTime();
		});
		let slug = slugify(name);
		for (let i = 2; taken.has(slug); i++) slug = `${slugify(name)}-${i}`;
		taken.add(slug);
		const times = list.map((v) => v.publishedAt.getTime());
		series.push({
			slug,
			name,
			videos: parts,
			coverId: parts[0].id,
			first: new Date(Math.min(...times)),
			last: new Date(Math.max(...times)),
		});
	}
	return {
		latest: sorted.find((v) => !isFullService(v.title)) ?? null,
		series,
		singles,
		services,
	};
}

/** The series (or collection) a video belongs to, for its own page. */
export function collectionOf(
	lib: Library,
	id: string,
): { slug: string; name: string; videos: Video[] } | null {
	for (const s of lib.series) {
		if (s.videos.some((v) => v.id === id)) return s;
	}
	if (lib.singles.some((v) => v.id === id)) {
		return { slug: SINGLES_SLUG, name: "Single messages", videos: lib.singles };
	}
	if (lib.services.some((v) => v.id === id)) {
		return { slug: SERVICES_SLUG, name: "Full services", videos: lib.services };
	}
	return null;
}

/** Today when it's Sunday, else the coming Sunday. */
export function nextSunday(today: Ymd): Ymd {
	const w = weekday(today);
	return w === 0 ? today : addDays(today, 7 - w);
}

/** When the church goes live on YouTube (the "Heart City Live | 10AM" stream). */
export const LIVE_TIME = "10 AM";

/** "Dec 13" in the church's time zone. */
export function shortDay(d: Date, tz: string): string {
	return d.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: tz,
	});
}

/** "Nov 8 – Dec 6", or one day when they match. */
export function spanText(first: Date, last: Date, tz: string): string {
	const a = shortDay(first, tz);
	const b = shortDay(last, tz);
	return a === b ? a : `${a} – ${b}`;
}

/** A series page by slug; also the two special collections (newest first). */
export function findCollection(
	lib: Library,
	slug: string,
): {
	name: string;
	videos: Video[];
	numbered: boolean;
	coverId: string;
} | null {
	if (slug === SINGLES_SLUG && lib.singles.length) {
		return {
			name: "Single messages",
			videos: lib.singles,
			numbered: false,
			coverId: lib.singles[0].id,
		};
	}
	if (slug === SERVICES_SLUG && lib.services.length) {
		return {
			name: "Full services",
			videos: lib.services,
			numbered: false,
			coverId: lib.services[0].id,
		};
	}
	const s = lib.series.find((x) => x.slug === slug);
	return s
		? { name: s.name, videos: s.videos, numbered: true, coverId: s.coverId }
		: null;
}
