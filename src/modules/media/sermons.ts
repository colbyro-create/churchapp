// Sermons from the church's YouTube channel (docs/07 § 34). Public data —
// no sign-in or permission needed to read it; cached for 30 minutes so a
// new upload shows up on its own without hammering YouTube.

import "server-only";
import { dedupeByTitle, parseYouTubeFeed, type Video } from "./youtube";

/** Heart City Church on YouTube (@heartcitychurch1280). */
export const YOUTUBE = {
	handle: "heartcitychurch1280",
	channelId: "UC-I0bKTZ2gvvHpTj89P9jVg",
	channelUrl: "https://www.youtube.com/@heartcitychurch1280",
	liveUrl: "https://www.youtube.com/@heartcitychurch1280/live",
} as const;

const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE.channelId}`;

export type SermonFeed = { videos: Video[]; ok: boolean };

async function loadFeed(): Promise<SermonFeed> {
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
