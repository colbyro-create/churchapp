// Sermons from the church's YouTube channel (docs/07 § 34). Public data —
// no sign-in or permission needed. Read straight from YouTube by the sermon
// sync (sync.ts, docs/07 § 116); pages read the sermons table.
//
// Only regular videos count: the church livestreams every Sunday, then
// uploads the trimmed message as its own video. YouTube keeps regular
// videos (UULF…) and livestreams (UULV…) in separate lists, so the library
// reads the regular-videos list and uses the livestream list only to keep
// streams out.

import "server-only";
import { YOUTUBE } from "./links";
import {
	livestreamsPlaylistId,
	parsePlaylistPage,
	parseYouTubeFeed,
	type Video,
	videosOnlyPlaylistId,
} from "./youtube";

export { YOUTUBE };

const feedUrl = (q: string) => `https://www.youtube.com/feeds/videos.xml?${q}`;

export type SermonFeed = { videos: Video[]; ok: boolean };

/** Up to 500 videos (10 pages of 50) — about 10 years of Sundays. */
const MAX_PAGES = 10;

function fetchOpts(fresh: boolean) {
	return {
		...(fresh
			? { cache: "no-store" as const }
			: { next: { revalidate: 1800 } }),
		signal: AbortSignal.timeout(8000),
	};
}

/**
 * Every video in a playlist, via the YouTube Data API, when YOUTUBE_API_KEY
 * is set in Vercel (docs/07 § 103). Null when there's no key or YouTube
 * says no, so the free feed (newest 15) is used instead.
 */
async function loadPlaylistApi(
	playlist: string,
	fresh: boolean,
): Promise<Video[] | null> {
	const key = process.env.YOUTUBE_API_KEY?.trim();
	if (!key) return null;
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
			const res = await fetch(url, fetchOpts(fresh));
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

async function loadRss(query: string, fresh: boolean): Promise<Video[] | null> {
	try {
		const res = await fetch(feedUrl(query), fetchOpts(fresh));
		if (!res.ok) {
			console.error("youtube feed: failed", res.status);
			return null;
		}
		return parseYouTubeFeed(await res.text());
	} catch (err) {
		console.error(
			"youtube feed: failed",
			err instanceof Error ? err.message : err,
		);
		return null;
	}
}

/** One playlist: the API (every video) first, else the feed (newest 15). */
async function loadPlaylist(
	playlist: string,
	fresh: boolean,
): Promise<Video[] | null> {
	const all = await loadPlaylistApi(playlist, fresh);
	if (all?.length) return all;
	return loadRss(`playlist_id=${playlist}`, fresh);
}

async function loadFeed(fresh = false): Promise<SermonFeed> {
	const videos =
		(await loadPlaylist(videosOnlyPlaylistId(YOUTUBE.channelId), fresh)) ??
		// Last resort: every upload; livestreams are then kept out by title
		// and by the livestream list.
		(await loadRss(`channel_id=${YOUTUBE.channelId}`, fresh));
	return videos ? { videos, ok: true } : { videos: [], ok: false };
}

/**
 * Regular videos straight from YouTube, no cache — for the sermon sync
 * (docs/07 § 116). Null when YouTube can't be reached.
 */
export async function loadChannelVideos(): Promise<Video[] | null> {
	const feed = await loadFeed(true);
	return feed.ok ? feed.videos : null;
}

/** Ids of the channel's livestreams (never sermons). Null if unreachable. */
export async function loadLivestreamIds(): Promise<Set<string> | null> {
	const lives = await loadPlaylist(
		livestreamsPlaylistId(YOUTUBE.channelId),
		true,
	);
	return lives ? new Set(lives.map((v) => v.id)) : null;
}
