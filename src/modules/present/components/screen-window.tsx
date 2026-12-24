"use client";
// A projector, back-wall or lobby window (docs/07 §§ 125–126). It draws
// whatever the operator window sends. Drag it onto the right display, then
// tap Full screen. Only the projector plays video sound and reports how far
// along the video is.
import { Maximize } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ScreenKind } from "../channel";
import { openChannel, type PresentMessage, type VideoStatus } from "../channel";
import { EMPTY_FRAME, type Frame } from "../frame";
import { frameForScreen, type StageLayout } from "../screens";
import {
	LobbyScreen,
	ProjectorScreen,
	StageScreen,
	StreamScreen,
} from "./screens";

const NAME: Record<ScreenKind, string> = {
	projector: "Projector",
	stage: "Back wall",
	lobby: "Lobby",
	stream: "Livestream words",
};

export function ScreenWindow({
	planId,
	kind,
	bg,
	screenId = null,
	layout = "singers",
	name,
}: {
	planId: string;
	kind: ScreenKind;
	bg?: "green" | "black";
	/** Which named screen this is (docs/07 § 132); setups key on it. */
	screenId?: string | null;
	layout?: StageLayout;
	name?: string;
}) {
	const [raw, setFrame] = useState<Frame>(EMPTY_FRAME);
	// Older links have no screen id: fall back to the default screen of
	// this kind so setups still apply.
	const frame = frameForScreen(raw, screenId ?? kind);
	const [status, setStatus] = useState<VideoStatus | null>(null);
	const [seek, setSeek] = useState<{ key: number; t: number } | null>(null);
	const chRef = useRef<BroadcastChannel | null>(null);
	const lastSent = useRef(0);
	const [full, setFull] = useState(false);
	const [idle, setIdle] = useState(false);

	useEffect(() => {
		const ch = openChannel(planId);
		if (!ch) return;
		chRef.current = ch;
		ch.onmessage = (e: MessageEvent<PresentMessage>) => {
			const m = e.data;
			if (m?.type === "frame") setFrame(m.frame);
			else if (m?.type === "seek") setSeek({ key: m.key, t: m.t });
			else if (m?.type === "status") setStatus(m.status);
		};
		ch.postMessage({ type: "hello" } satisfies PresentMessage);
		return () => ch.close();
	}, [planId]);

	// Projector → everyone, at most 4 times a second (always on changes).
	const onStatus = useCallback((s: VideoStatus) => {
		const now = Date.now();
		setStatus(s);
		if (!s.ended && !s.blocked && now - lastSent.current < 250) return;
		lastSent.current = now;
		chRef.current?.postMessage({
			type: "status",
			status: s,
		} satisfies PresentMessage);
	}, []);

	useEffect(() => {
		const onFs = () => setFull(!!document.fullscreenElement);
		document.addEventListener("fullscreenchange", onFs);
		return () => document.removeEventListener("fullscreenchange", onFs);
	}, []);

	// Hide the button and cursor after a few still seconds.
	useEffect(() => {
		let t: ReturnType<typeof setTimeout>;
		const wake = () => {
			setIdle(false);
			clearTimeout(t);
			t = setTimeout(() => setIdle(true), 3000);
		};
		wake();
		window.addEventListener("mousemove", wake);
		return () => {
			clearTimeout(t);
			window.removeEventListener("mousemove", wake);
		};
	}, []);

	return (
		<div className={`fixed inset-0 bg-black ${idle ? "cursor-none" : ""}`}>
			{kind === "projector" ? (
				<ProjectorScreen frame={frame} link={{ seek, onStatus }} />
			) : kind === "lobby" ? (
				<LobbyScreen frame={frame} />
			) : kind === "stream" ? (
				<StreamScreen frame={frame} bg={bg} />
			) : (
				<StageScreen frame={frame} status={status} layout={layout} />
			)}
			{!full && !idle ? (
				<div className="absolute inset-x-0 top-0 flex flex-wrap items-center justify-center gap-3 bg-black/70 p-3 text-sm text-white">
					<span>
						{name ?? NAME[kind]} — drag this window onto that screen, then:
					</span>
					<button
						type="button"
						onClick={() =>
							document.documentElement.requestFullscreen?.().catch(() => {})
						}
						className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#016E82] px-5 font-semibold"
					>
						<Maximize className="size-4" aria-hidden="true" />
						Full screen
					</button>
				</div>
			) : null}
		</div>
	);
}
