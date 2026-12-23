"use client";
// Heart City Present operator (docs/07 § 125). Pick a slide to put it on
// screen; Next / Back (arrow keys, space or a clicker) step through the
// whole service. Opens the projector and back-wall windows and keeps them
// in step — on this computer, so it keeps going if the internet drops.

import {
	ArrowLeft,
	ArrowRight,
	CircleOff,
	Eraser,
	MonitorUp,
	RefreshCw,
	Users,
	Wifi,
	WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import { openChannel, type PresentMessage } from "../channel";
import type { Backdrop, Cue } from "../deck";
import { frameFor, type Mode, type Position, positions, step } from "../frame";
import { ProjectorScreen, StageScreen } from "./screens";

type Live = { cueId: string; slide: number } | null;

function toPos(cues: Cue[], live: Live): Position | null {
	if (!live) return null;
	const cue = cues.findIndex((c) => c.id === live.cueId);
	if (cue === -1) return null;
	const max = cues[cue].slides.length - 1;
	return { cue, slide: max < 0 ? -1 : Math.min(live.slide, max) };
}

function usePreload(backdrops: Backdrop[]) {
	const [ready, setReady] = useState(0);
	const key = backdrops.map((b) => b.id).join(",");
	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed by ids
	useEffect(() => {
		setReady(0);
		const done = () => setReady((n) => n + 1);
		const els: (HTMLImageElement | HTMLVideoElement)[] = [];
		for (const b of backdrops) {
			if (!b.url) {
				done();
				continue;
			}
			if (b.kind === "image") {
				const img = new Image();
				img.onload = done;
				img.onerror = done;
				img.src = b.url;
				els.push(img);
			} else {
				const v = document.createElement("video");
				v.preload = "auto";
				v.muted = true;
				v.oncanplaythrough = done;
				v.onerror = done;
				v.src = b.url;
				v.load();
				els.push(v);
			}
		}
		return () => {
			for (const el of els) el.removeAttribute("src");
		};
	}, [key]);
	return Math.min(ready, backdrops.length);
}

const btn =
	"inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-semibold text-base transition-colors disabled:opacity-40";

export function Operator({
	planId,
	title,
	when,
	cues,
	backdrops,
}: {
	planId: string;
	title: string;
	when: string;
	cues: Cue[];
	backdrops: Backdrop[];
}) {
	const router = useRouter();
	const [live, setLive] = useState<Live>(null);
	const [mode, setMode] = useState<Mode>("logo");
	const [viewing, setViewing] = useState<string | null>(
		cues.find((c) => c.kind !== "header")?.id ?? null,
	);
	const [seq, setSeq] = useState(1);
	const [online, setOnline] = useState(true);
	const [reloading, setReloading] = useState(false);
	const channel = useRef<BroadcastChannel | null>(null);
	const list = useMemo(() => positions(cues), [cues]);
	const pos = toPos(cues, live);
	const frame = useMemo(
		() => frameFor(cues, pos, mode, seq),
		[cues, pos, mode, seq],
	);
	const frameRef = useRef(frame);
	frameRef.current = frame;
	const ready = usePreload(backdrops);

	useEffect(() => {
		const ch = openChannel(planId);
		channel.current = ch;
		if (!ch) return;
		ch.onmessage = (e: MessageEvent<PresentMessage>) => {
			if (e.data?.type === "hello") {
				ch.postMessage({ type: "frame", frame: frameRef.current });
			}
		};
		return () => ch.close();
	}, [planId]);

	useEffect(() => {
		channel.current?.postMessage({
			type: "frame",
			frame,
		} satisfies PresentMessage);
	}, [frame]);

	useEffect(() => {
		setOnline(navigator.onLine);
		const on = () => setOnline(true);
		const off = () => setOnline(false);
		window.addEventListener("online", on);
		window.addEventListener("offline", off);
		return () => {
			window.removeEventListener("online", on);
			window.removeEventListener("offline", off);
		};
	}, []);

	const goTo = useCallback(
		(p: Position | null) => {
			if (!p) return;
			const cue = cues[p.cue];
			setLive({ cueId: cue.id, slide: p.slide });
			setViewing(cue.id);
			setMode("live");
			setSeq((n) => n + 1);
		},
		[cues],
	);
	const move = useCallback(
		(by: 1 | -1) => {
			// From the logo/black screen, Next shows the current slide again.
			if (mode !== "live" && mode !== "clear" && pos) {
				setMode("live");
				setSeq((n) => n + 1);
				return;
			}
			goTo(step(list, pos, by));
		},
		[goTo, list, pos, mode],
	);
	const toggle = useCallback((m: Mode) => {
		setMode((cur) => (cur === m ? "live" : m));
		setSeq((n) => n + 1);
	}, []);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (
				e.target instanceof HTMLElement &&
				e.target.closest("input,textarea,select")
			)
				return;
			const k = e.key;
			if (
				k === "ArrowRight" ||
				k === "ArrowDown" ||
				k === "PageDown" ||
				k === " "
			) {
				e.preventDefault();
				move(1);
			} else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp") {
				e.preventDefault();
				move(-1);
			} else if (k === "b" || k === "B" || k === ".") toggle("black");
			else if (k === "c" || k === "C") toggle("clear");
			else if (k === "l" || k === "L") toggle("logo");
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [move, toggle]);

	const openScreen = (kind: "projector" | "stage") => {
		window.open(
			`/present/${planId}/screen/${kind}`,
			`hc-${kind}-${planId}`,
			"popup,width=960,height=540",
		);
	};

	const reload = () => {
		setReloading(true);
		router.refresh();
		setTimeout(() => setReloading(false), 1200);
	};

	const viewCue = cues.find((c) => c.id === viewing) ?? null;
	const nextFrame = frameFor(cues, step(list, pos, 1), "live", 0);

	return (
		<div className="flex h-dvh flex-col bg-[#0b0f12] text-white">
			<header className="flex flex-wrap items-center gap-3 border-white/10 border-b px-4 py-2">
				<Link
					href="/present"
					className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-white/80 hover:bg-white/10"
				>
					<ArrowLeft className="size-4" aria-hidden="true" />
					<span className="sr-only">All services</span>
					<HcMark className="h-5 w-auto text-[#0197B2]" title="" />
				</Link>
				<div className="min-w-0 flex-1">
					<p className="truncate font-semibold">{title}</p>
					<p className="truncate text-white/60 text-xs">{when}</p>
				</div>
				<span
					className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${online ? "bg-emerald-500/15 text-emerald-300" : "bg-[#F5B841]/20 text-[#F5B841]"}`}
				>
					{online ? (
						<Wifi className="size-3.5" aria-hidden="true" />
					) : (
						<WifiOff className="size-3.5" aria-hidden="true" />
					)}
					{online ? "Online" : "Offline — keeps going"}
					{backdrops.length ? ` · backdrops ${ready}/${backdrops.length}` : ""}
				</span>
				<button
					type="button"
					onClick={reload}
					className={`${btn} min-h-11 bg-white/10 px-4 text-sm hover:bg-white/15`}
					title="Get the latest changes from the leader app"
				>
					<RefreshCw
						className={`size-4 ${reloading ? "animate-spin" : ""}`}
						aria-hidden="true"
					/>
					Update slides
				</button>
				<button
					type="button"
					onClick={() => openScreen("projector")}
					className={`${btn} min-h-11 bg-[#016E82] px-4 text-sm hover:bg-[#0197B2]`}
				>
					<MonitorUp className="size-4" aria-hidden="true" />
					Projector
				</button>
				<button
					type="button"
					onClick={() => openScreen("stage")}
					className={`${btn} min-h-11 bg-[#016E82] px-4 text-sm hover:bg-[#0197B2]`}
				>
					<Users className="size-4" aria-hidden="true" />
					Back wall
				</button>
			</header>

			<div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_22rem]">
				<nav
					aria-label="Order of service"
					className="hidden min-h-0 overflow-y-auto border-white/10 border-r p-2 md:block"
				>
					<ol className="flex flex-col gap-0.5">
						{cues.map((c) =>
							c.kind === "header" ? (
								<li
									key={c.id}
									className="px-3 pt-3 pb-1 font-semibold text-[11px] text-white/45 uppercase tracking-wide"
								>
									{c.title}
								</li>
							) : (
								<li key={c.id}>
									<button
										type="button"
										onClick={() => setViewing(c.id)}
										className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${viewing === c.id ? "bg-white/12 bg-white/10" : "hover:bg-white/5"}`}
									>
										<span
											className={`size-2 shrink-0 rounded-full ${live?.cueId === c.id ? "bg-[#F26B4F]" : "bg-transparent"}`}
											aria-hidden="true"
										/>
										<span className="min-w-0 flex-1">
											<span className="block truncate font-medium">
												{c.title}
											</span>
											<span className="block truncate text-white/50 text-xs">
												{c.slides.length
													? `${c.slides.length} ${c.slides.length === 1 ? "slide" : "slides"}`
													: c.empty}
												{c.detail ? ` · ${c.detail}` : ""}
											</span>
										</span>
									</button>
								</li>
							),
						)}
					</ol>
				</nav>

				<section aria-label="Slides" className="min-h-0 overflow-y-auto p-4">
					{/* Phones/narrow: pick an item here. */}
					<label className="mb-3 block md:hidden">
						<span className="sr-only">Item</span>
						<select
							value={viewing ?? ""}
							onChange={(e) => setViewing(e.target.value)}
							className="h-11 w-full rounded-xl bg-white/10 px-3"
						>
							{cues
								.filter((c) => c.kind !== "header")
								.map((c) => (
									<option key={c.id} value={c.id}>
										{c.title}
									</option>
								))}
						</select>
					</label>
					{viewCue ? (
						<>
							<div className="mb-3 flex flex-wrap items-baseline gap-x-3">
								<h2 className="font-semibold text-xl">{viewCue.title}</h2>
								{viewCue.detail ? (
									<span className="text-sm text-white/55">
										{viewCue.detail}
									</span>
								) : null}
								{viewCue.stageNote ? (
									<span className="text-[#F26B4F] text-sm">
										Band: {viewCue.stageNote}
									</span>
								) : null}
							</div>
							{viewCue.slides.length === 0 ? (
								<button
									type="button"
									onClick={() =>
										goTo({
											cue: cues.indexOf(viewCue),
											slide: -1,
										})
									}
									className={`w-full max-w-md rounded-2xl border-2 p-1 text-left ${live?.cueId === viewCue.id ? "border-[#F26B4F]" : "border-transparent hover:border-white/30"}`}
								>
									<div className="aspect-video overflow-hidden rounded-xl">
										<ProjectorScreen
											preview
											frame={frameFor(
												cues,
												{ cue: cues.indexOf(viewCue), slide: -1 },
												"live",
												0,
											)}
										/>
									</div>
									<p className="px-2 py-1 text-sm text-white/60">
										{viewCue.empty} Tap to show it.
									</p>
								</button>
							) : (
								<ol className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4">
									{viewCue.slides.map((s, i) => {
										const isLive =
											live?.cueId === viewCue.id && pos?.slide === i;
										return (
											// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
											<li key={i}>
												<button
													type="button"
													onClick={() =>
														goTo({ cue: cues.indexOf(viewCue), slide: i })
													}
													aria-current={isLive ? "true" : undefined}
													className={`w-full rounded-2xl border-2 p-1 text-left ${isLive ? "border-[#F26B4F]" : "border-transparent hover:border-white/30"}`}
												>
													<div className="aspect-video overflow-hidden rounded-xl">
														<ProjectorScreen
															preview
															frame={{
																...frameFor(
																	cues,
																	{ cue: cues.indexOf(viewCue), slide: i },
																	"live",
																	0,
																),
															}}
														/>
													</div>
													<p className="flex justify-between px-2 py-1 text-white/60 text-xs">
														<span>{s.label ?? `Slide ${i + 1}`}</span>
														<span>{i + 1}</span>
													</p>
												</button>
											</li>
										);
									})}
								</ol>
							)}
						</>
					) : (
						<p className="text-white/60">This service has no items yet.</p>
					)}
				</section>

				<aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto border-white/10 border-l p-4 xl:flex">
					<Preview label="On screen now" live>
						<ProjectorScreen preview frame={frame} />
					</Preview>
					<Preview label="Up next">
						<ProjectorScreen preview frame={nextFrame} />
					</Preview>
					<Preview label="Back wall">
						<StageScreen frame={frame} />
					</Preview>
				</aside>
			</div>

			<footer className="flex flex-wrap items-center justify-center gap-2 border-white/10 border-t bg-black/40 p-3">
				<button
					type="button"
					onClick={() => move(-1)}
					className={`${btn} bg-white/10 hover:bg-white/15`}
				>
					<ArrowLeft className="size-5" aria-hidden="true" />
					Back
				</button>
				<button
					type="button"
					onClick={() => move(1)}
					className={`${btn} min-w-40 bg-[#016E82] text-lg hover:bg-[#0197B2]`}
				>
					Next
					<ArrowRight className="size-5" aria-hidden="true" />
				</button>
				<span className="mx-1 hidden h-8 w-px bg-white/15 sm:block" />
				<button
					type="button"
					onClick={() => toggle("clear")}
					aria-pressed={mode === "clear"}
					className={`${btn} ${mode === "clear" ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
				>
					<Eraser className="size-4" aria-hidden="true" />
					Clear words
				</button>
				<button
					type="button"
					onClick={() => toggle("logo")}
					aria-pressed={mode === "logo"}
					className={`${btn} ${mode === "logo" ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
				>
					<HcMark className="h-3.5 w-auto" title="" />
					Logo
				</button>
				<button
					type="button"
					onClick={() => toggle("black")}
					aria-pressed={mode === "black"}
					className={`${btn} ${mode === "black" ? "bg-[#F5B841] text-black" : "bg-white/10 hover:bg-white/15"}`}
				>
					<CircleOff className="size-4" aria-hidden="true" />
					Black
				</button>
				<span className="hidden text-white/40 text-xs lg:inline">
					Keys: → Next · ← Back · C clear · L logo · B black
				</span>
			</footer>
		</div>
	);
}

function Preview({
	label,
	live,
	children,
}: {
	label: string;
	live?: boolean;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1.5">
			<span
				className={`font-semibold text-xs uppercase tracking-wide ${live ? "text-[#F26B4F]" : "text-white/50"}`}
			>
				{label}
			</span>
			<div className="aspect-video overflow-hidden rounded-xl ring-1 ring-white/10">
				{children}
			</div>
		</div>
	);
}
