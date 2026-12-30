// YouTube sermons (docs/07 § 34). Pure: parses the channel's public video
// feed (https://www.youtube.com/feeds/videos.xml?channel_id=…, newest 15,
// no account or key needed) and groups titles into series.

export type Video = {
	id: string;
	title: string;
	publishedAt: Date;
	thumbnail: string;
	description: string;
	/** "The Table" for "The Table | pt 5"; null when there's no series. */
	series: string | null;
	/** A YouTube Short (the feed links it as /shorts/…). */
	short?: boolean;
};

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function isVideoId(id: string): boolean {
	return VIDEO_ID.test(id);
}

const ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
};

export function decodeXml(text: string): string {
	return text.replace(
		/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
		(whole, code: string) => {
			if (code[0] === "#") {
				const n =
					code[1] === "x" || code[1] === "X"
						? Number.parseInt(code.slice(2), 16)
						: Number.parseInt(code.slice(1), 10);
				return Number.isFinite(n) && n > 0 && n < 0x110000
					? String.fromCodePoint(n)
					: whole;
			}
			return ENTITIES[code.toLowerCase()] ?? whole;
		},
	);
}

function tag(block: string, name: string): string | null {
	const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(
		block,
	);
	return m ? decodeXml(m[1].trim()) : null;
}

/**
 * Series name from a sermon title: "The Table | pt 5" → "The Table",
 * "Culture Setters pt 9 | Joy" → "Culture Setters", "The Table pt 1" →
 * "The Table". Titles without a part number or "|" have no series.
 */
export function seriesOf(title: string): string | null {
	const t = title.replace(/\s+/g, " ").trim();
	const part = /^(.+?)\s+(?:pt|part)\.?\s*\d+\b/i.exec(t);
	if (part) return tidySeries(part[1]);
	const bar = t.split("|");
	if (bar.length > 1 && bar[0].trim()) return tidySeries(bar[0]);
	return null;
}

function tidySeries(s: string): string | null {
	const clean = s.replace(/[|:\-–—\s]+$/, "").trim();
	if (!clean) return null;
	// "Culture setters" and "Culture Setters" are the same series.
	return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Parse the feed; skips entries that are missing an id, title or date. */
export function parseYouTubeFeed(xml: string): Video[] {
	const out: Video[] = [];
	for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
		const block = m[1];
		const id = tag(block, "yt:videoId");
		const title = tag(block, "title");
		const published = tag(block, "published");
		if (!id || !isVideoId(id) || !title || !published) continue;
		const publishedAt = new Date(published);
		if (Number.isNaN(publishedAt.getTime())) continue;
		out.push({
			id,
			title,
			publishedAt,
			// Built from the id, so we never echo an arbitrary feed URL.
			thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
			description: tag(block, "media:description") ?? "",
			series: seriesOf(title),
			short: /href="https:\/\/www\.youtube\.com\/shorts\//.test(block),
		});
	}
	return out.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
}

/**
 * The church sometimes posts the same message twice (livestream + edited
 * upload). Keep the newest copy of each title, dated by the first upload
 * (closest to the Sunday it was preached).
 */
export function dedupeByTitle(videos: Video[]): Video[] {
	const kept = new Map<string, Video>();
	const sorted = videos
		.slice()
		.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
	for (const v of sorted) {
		const key = v.title.toLowerCase().replace(/\s+/g, " ").trim();
		const first = kept.get(key);
		if (!first) kept.set(key, v);
		else if (v.publishedAt < first.publishedAt) {
			kept.set(key, { ...first, publishedAt: v.publishedAt });
		}
	}
	return [...kept.values()].sort(
		(a, b) => b.publishedAt.getTime() - a.publishedAt.getTime(),
	);
}

/** Series in the order of their newest message. */
export function groupBySeries(
	videos: Video[],
): Array<{ series: string | null; videos: Video[] }> {
	const groups = new Map<string, { series: string | null; videos: Video[] }>();
	for (const v of videos) {
		const key = v.series ?? "";
		const g = groups.get(key) ?? { series: v.series, videos: [] };
		g.videos.push(v);
		groups.set(key, g);
	}
	return [...groups.values()];
}

// ─── YouTube Data API (optional, docs/07 § 103) ────────────────────────────
// With YOUTUBE_API_KEY set, every upload is listed (not just the feed's
// newest 15) from the channel's uploads playlist.

/** The channel's uploads playlist: "UC…" → "UU…". */
export function uploadsPlaylistId(channelId: string): string {
	return channelId.startsWith("UC") ? `UU${channelId.slice(2)}` : channelId;
}

/**
 * YouTube's own split of a channel's uploads: "UULF…" = regular videos only
 * (no livestreams, no Shorts), "UULV…" = livestreams only. The church
 * streams every Sunday and uploads the trimmed message as a regular video,
 * so the sermon library reads UULF (docs/07 § 116).
 */
export function videosOnlyPlaylistId(channelId: string): string {
	return channelId.startsWith("UC") ? `UULF${channelId.slice(2)}` : channelId;
}
export function livestreamsPlaylistId(channelId: string): string {
	return channelId.startsWith("UC") ? `UULV${channelId.slice(2)}` : channelId;
}

type PlaylistJson = {
	nextPageToken?: unknown;
	items?: Array<{
		snippet?: {
			title?: unknown;
			description?: unknown;
			publishedAt?: unknown;
			resourceId?: { videoId?: unknown };
		};
		contentDetails?: { videoId?: unknown; videoPublishedAt?: unknown };
	}>;
};

/** One page of playlistItems; skips private / deleted videos and bad rows. */
export function parsePlaylistPage(json: unknown): {
	videos: Video[];
	next: string | null;
} {
	const page = (json ?? {}) as PlaylistJson;
	const videos: Video[] = [];
	for (const item of page.items ?? []) {
		const s = item.snippet ?? {};
		const rawId = item.contentDetails?.videoId ?? s.resourceId?.videoId;
		const id = typeof rawId === "string" ? rawId : "";
		const title = typeof s.title === "string" ? s.title.trim() : "";
		const when =
			typeof item.contentDetails?.videoPublishedAt === "string"
				? item.contentDetails.videoPublishedAt
				: typeof s.publishedAt === "string"
					? s.publishedAt
					: "";
		if (!isVideoId(id) || !title || !when) continue;
		if (/^(private|deleted) video$/i.test(title)) continue;
		const publishedAt = new Date(when);
		if (Number.isNaN(publishedAt.getTime())) continue;
		videos.push({
			id,
			title,
			publishedAt,
			thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
			description: typeof s.description === "string" ? s.description : "",
			series: seriesOf(title),
		});
	}
	const next =
		typeof page.nextPageToken === "string" && page.nextPageToken
			? page.nextPageToken
			: null;
	return { videos, next };
}
