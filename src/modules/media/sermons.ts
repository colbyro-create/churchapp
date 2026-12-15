// Sermons from the church's YouTube channel (docs/07 § 34). Public data —
// no sign-in or permission needed to read it; cached for 30 minutes so a
// new upload shows up on its own without hammering YouTube.

import "server-only";
import { YOUTUBE } from "./links";
import {
	dedupeByTitle,
	parsePlaylistPage,
	parseYouTubeFeed,
	uploadsPlaylistId,
	type Video,
} from "./youtube";

export { YOUTUBE };

const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE.channelId}`;

export type SermonFeed = { videos: Video[]; ok: boolean };

/** Up to 500 uploads (10 pages of 50) — about 10 years of Sundays. */
const MAX_PAGES = 10;

/**
 * Every upload, via the YouTube Data API, when YOUTUBE_API_KEY is set in
 * Vercel (docs/07 § 103). Null when there's no key or YouTube says no, so
 * the free feed (newest 15) is used instead.
 */
async function loadAllUploads(): Promise<Video[] | null> {
	const key = process.env.YOUTUBE_API_KEY?.trim();
	if (!key) return null;
	const playlist = uploadsPlaylistId(YOUTUBE.channelId);
	const videos: Video[] = [];
	let token: string | null = null;
	try {
		for (let page = 0; page < MAX_PAGES; page++) {
			const url = new URL(
				"https://www.googleapis.com/youtube/v3/playlistItems",
			);
			url.searchParams.set("part", "snippet,contentDetails");
			url.searchParams.set("maxResults", "50");
			url.searchParams.set("playlistId", playlist);
			url.searchParams.set("key", key);
			if (token) url.searchParams.set("pageToken", token);
			const res = await fetch(url, {
				next: { revalidate: 1800 },
				signal: AbortSignal.timeout(8000),
			});
			if (!res.ok) {
				console.error("youtube api: list failed", res.status);
				return page === 0 ? null : videos;
			}
			const parsed = parsePlaylistPage(await res.json());
			videos.push(...parsed.videos);
			token = parsed.next;
			if (!token) break;
		}
		return videos.sort(
			(a, b) => b.publishedAt.getTime() - a.publishedAt.getTime(),
		);
	} catch (err) {
		console.error(
			"youtube api: list failed",
			err instanceof Error ? err.message : err,
		);
		return videos.length ? videos : null;
	}
}

async function loadFeed(): Promise<SermonFeed> {
	const all = await loadAllUploads();
	if (all?.length) return { videos: all, ok: true };
	try {
		const res = await fetch(FEED_URL, {
			next: { revalidate: 1800 },
			signal: AbortSignal.timeout(8000),
		});
		if (!res.ok) return { videos: [], ok: false };
		return { videos: parseYouTubeFeed(await res.text()), ok: true };
	} catch {
		return { videos: [], ok: false };
	}
}

/** Recent messages, newest first, each title once. */
export async function getSermons(): Promise<SermonFeed> {
	const feed = await loadFeed();
	return { ...feed, videos: dedupeByTitle(feed.videos) };
}

/**
 * One recent message by id — only videos from the church's own feed
 * (including a second copy hidden from the list, so shared links work).
 */
export async function getSermon(id: string): Promise<Video | null> {
	const { videos } = await loadFeed();
	return videos.find((v) => v.id === id) ?? null;
}
