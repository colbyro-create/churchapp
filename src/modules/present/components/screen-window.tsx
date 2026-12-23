"use client";
// A projector or back-wall window (docs/07 § 125). It draws whatever the
// operator window sends. Drag it onto the right display, then tap Full
// screen.
import { Maximize } from "lucide-react";
import { useEffect, useState } from "react";
import { openChannel, type PresentMessage } from "../channel";
import { EMPTY_FRAME, type Frame } from "../frame";
import { ProjectorScreen, StageScreen } from "./screens";

export function ScreenWindow({
	planId,
	kind,
}: {
	planId: string;
	kind: "projector" | "stage";
}) {
	const [frame, setFrame] = useState<Frame>(EMPTY_FRAME);
	const [full, setFull] = useState(false);
	const [idle, setIdle] = useState(false);

	useEffect(() => {
		const ch = openChannel(planId);
		if (!ch) return;
		ch.onmessage = (e: MessageEvent<PresentMessage>) => {
			if (e.data?.type === "frame") setFrame(e.data.frame);
		};
		ch.postMessage({ type: "hello" } satisfies PresentMessage);
		return () => ch.close();
	}, [planId]);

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
				<ProjectorScreen frame={frame} />
			) : (
				<StageScreen frame={frame} />
			)}
			{!full && !idle ? (
				<div className="absolute inset-x-0 top-0 flex flex-wrap items-center justify-center gap-3 bg-black/70 p-3 text-sm text-white">
					<span>
						{kind === "projector" ? "Projector" : "Back wall"} — drag this
						window onto that screen, then:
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
