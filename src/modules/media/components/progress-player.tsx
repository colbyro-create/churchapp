"use client";

// YouTube player that remembers where you got to (docs/07 § 116): starts
// where you left off and saves your place every 15 seconds while it plays,
// when you pause, and at the end — for Continue watching. Uses YouTube's
// own player script in privacy-enhanced mode (youtube-nocookie.com).

import { useEffect, useRef } from "react";
import { saveProgressAction } from "../actions";

type YTPlayer = {
	getCurrentTime(): number;
	getDuration(): number;
	destroy(): void;
};

type YTNamespace = {
	Player: new (
		el: HTMLElement,
		opts: {
			videoId: string;
			host?: string;
			playerVars?: Record<string, string | number>;
			events?: {
				onStateChange?: (e: { data: number }) => void;
			};
		},
	) => YTPlayer;
};

declare global {
	interface Window {
		YT?: YTNamespace;
		onYouTubeIframeAPIReady?: () => void;
	}
}

const PLAYING = 1;
const PAUSED = 2;
const ENDED = 0;

let loading: Promise<YTNamespace> | null = null;

function loadApi(): Promise<YTNamespace> {
	if (window.YT?.Player) return Promise.resolve(window.YT);
	if (loading) return loading;
	loading = new Promise((resolve) => {
		const prev = window.onYouTubeIframeAPIReady;
		window.onYouTubeIframeAPIReady = () => {
			prev?.();
			if (window.YT) resolve(window.YT);
		};
		const s = document.createElement("script");
		s.src = "https://www.youtube.com/iframe_api";
		s.async = true;
		document.head.appendChild(s);
	});
	return loading;
}

export function ProgressPlayer({
	videoId,
	sermonId,
	title,
	startAt,
	track,
}: {
	videoId: string;
	sermonId: string;
	title: string;
	startAt: number;
	/** False for signed-out viewers: plays without saving. */
	track: boolean;
}) {
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		let player: YTPlayer | null = null;
		let timer: ReturnType<typeof setInterval> | null = null;
		let gone = false;
		let lastSaved = -1;
		const save = (end = false) => {
			if (!track || !player) return;
			const duration = Math.floor(player.getDuration() || 0);
			const seconds = end ? duration : Math.floor(player.getCurrentTime() || 0);
			if (!duration || seconds === lastSaved) return;
			lastSaved = seconds;
			void saveProgressAction({ sermonId, seconds, duration });
		};
		loadApi().then((YT) => {
			if (gone || !box.current) return;
			const el = document.createElement("div");
			box.current.appendChild(el);
			player = new YT.Player(el, {
				videoId,
				host: "https://www.youtube-nocookie.com",
				playerVars: {
					rel: 0,
					modestbranding: 1,
					playsinline: 1,
					start: startAt,
				},
				events: {
					onStateChange: (e) => {
						if (e.data === PLAYING && !timer) {
							timer = setInterval(() => save(), 15_000);
						} else if (e.data === PAUSED || e.data === ENDED) {
							if (timer) clearInterval(timer);
							timer = null;
							save(e.data === ENDED);
						}
					},
				},
			});
		});
		const onHide = () => {
			if (document.visibilityState === "hidden") save();
		};
		document.addEventListener("visibilitychange", onHide);
		return () => {
			gone = true;
			save();
			if (timer) clearInterval(timer);
			document.removeEventListener("visibilitychange", onHide);
			player?.destroy();
		};
	}, [videoId, sermonId, startAt, track]);

	return (
		<div
			ref={box}
			title={title}
			className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-lg [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:size-full"
		/>
	);
}
