// Sharp YouTube thumbnails. YouTube's default picture (hqdefault, 480x360
// with black bars) looks soft on a phone or iPad screen. Bigger sizes exist
// for most uploads but not all, and a missing one comes back as a grey
// placeholder, so we ask once (a tiny HEAD request) and remember the answer.

import { isVideoId } from "./youtube";

/** Largest first. `maxresdefault` = 1280x720, `sddefault` = 640x480. */
const SIZES = ["maxresdefault", "sddefault", "hqdefault"] as const;
export type ThumbSize = (typeof SIZES)[number];

const known = new Map<string, string>();

export function thumbUrl(id: string, size: ThumbSize): string {
	return `https://i.ytimg.com/vi/${id}/${size}.jpg`;
}

type Head = (url: string) => Promise<boolean>;

const headOk: Head = async (url) => {
	try {
		const res = await fetch(url, {
			method: "HEAD",
			signal: AbortSignal.timeout(1500),
			cache: "force-cache",
		});
		return res.ok;
	} catch {
		return false;
	}
};

/**
 * The sharpest thumbnail that exists, no larger than `largest`. Falls back
 * to hqdefault (always there) if YouTube can't be reached.
 */
export async function bestThumbnail(
	id: string,
	largest: ThumbSize = "maxresdefault",
	head: Head = headOk,
): Promise<string | null> {
	if (!isVideoId(id)) return null;
	const key = `${id}:${largest}`;
	const hit = known.get(key);
	if (hit) return hit;
	const tries = SIZES.slice(SIZES.indexOf(largest), -1);
	let url = thumbUrl(id, "hqdefault");
	for (const size of tries) {
		if (await head(thumbUrl(id, size))) {
			url = thumbUrl(id, size);
			break;
		}
	}
	known.set(key, url);
	return url;
}

/** Many at once (in parallel), as a map id → url. */
export async function bestThumbnails(
	ids: string[],
	largest: ThumbSize,
	head: Head = headOk,
): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	await Promise.all(
		ids.map(async (id) => {
			const url = await bestThumbnail(id, largest, head);
			if (url) out.set(id, url);
		}),
	);
	return out;
}
