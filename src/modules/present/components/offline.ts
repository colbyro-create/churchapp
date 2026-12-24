"use client";
// "Get ready for Sunday" (docs/07 § 127): download every picture and video
// this service uses onto this computer, so the screens keep going with no
// internet at all. Files are kept in the browser's cache (by file id) and
// handed to the screen windows as local links.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Backdrop } from "../deck";

const CACHE = "hc-present-media-v1";
const keyFor = (id: string) => `/__present-media/${encodeURIComponent(id)}`;

export type OfflineState = {
	local: Record<string, string>;
	done: number;
	total: number;
	failed: number;
	busy: boolean;
};

export function useOfflineMedia(files: Backdrop[]) {
	const [s, setS] = useState<OfflineState>({
		local: {},
		done: 0,
		total: 0,
		failed: 0,
		busy: false,
	});
	const made = useRef<string[]>([]);
	const ids = files.map((f) => f.id).join(",");

	const use = useCallback((id: string, blob: Blob) => {
		const url = URL.createObjectURL(blob);
		made.current.push(url);
		setS((p) => ({ ...p, local: { ...p.local, [id]: url } }));
	}, []);

	// Files already saved on an earlier visit are used straight away.
	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed by ids
	useEffect(() => {
		if (typeof caches === "undefined") return;
		let stop = false;
		(async () => {
			const cache = await caches.open(CACHE).catch(() => null);
			if (!cache) return;
			for (const f of files) {
				const hit = await cache.match(keyFor(f.id)).catch(() => undefined);
				if (stop) return;
				if (hit) use(f.id, await hit.blob());
			}
		})();
		return () => {
			stop = true;
		};
	}, [ids]);

	useEffect(
		() => () => {
			for (const u of made.current) URL.revokeObjectURL(u);
		},
		[],
	);

	const download = useCallback(async () => {
		const want = files.filter((f) => f.url);
		setS((p) => ({ ...p, busy: true, done: 0, failed: 0, total: want.length }));
		const cache =
			typeof caches !== "undefined"
				? await caches.open(CACHE).catch(() => null)
				: null;
		for (const f of want) {
			try {
				const res = await fetch(f.url, { mode: "cors" });
				if (!res.ok) throw new Error(String(res.status));
				const blob = await res.blob();
				await cache
					?.put(
						keyFor(f.id),
						new Response(blob, {
							headers: {
								"Content-Type": blob.type || "application/octet-stream",
							},
						}),
					)
					.catch(() => {});
				use(f.id, blob);
				setS((p) => ({ ...p, done: p.done + 1 }));
			} catch {
				setS((p) => ({ ...p, done: p.done + 1, failed: p.failed + 1 }));
			}
		}
		setS((p) => ({ ...p, busy: false }));
	}, [files, use]);

	const saved = files.filter((f) => s.local[f.id]).length;
	return { ...s, saved, download };
}

/** Same file, pointed at the copy on this computer when there is one. */
export function localize<T extends Backdrop | null>(
	b: T,
	local: Record<string, string>,
): T {
	if (!b || !local[b.id]) return b;
	return { ...b, url: local[b.id] };
}
