"use client";
// Preach from the iPad (docs/07 § 127). Left: the preacher's notes for this
// step, with Apple Pencil marks. Right: what everyone sees, what's next,
// big Back / Next and the sermon timer. Works with the Present computer
// over the internet (about a second behind); a Bluetooth clicker or the
// arrow keys work too.

import {
	ArrowLeft,
	ArrowRight,
	Eraser,
	Hand,
	Highlighter,
	Minus,
	Moon,
	PenLine,
	Plus,
	Radio,
	Sun,
	Timer,
	Undo2,
	Wifi,
	WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import type { Cue } from "../deck";
import {
	EMPTY_FRAME,
	frameFor,
	indexOf,
	type Position,
	positions,
	step,
} from "../frame";
import { saveAnnotationsAction } from "../live-actions";
import type { AnnotationStroke, Annotations } from "../live-rules";
import type { Themes } from "../themes";
import { InkLayer, type InkTool } from "./ink-layer";
import { TimerBadge } from "./overlays";
import { ProjectorScreen } from "./screens";
import { useRemote } from "./use-remote";

const COLORS = ["#F26B4F", "#0197B2", "#F5B841", "#0B2E36"] as const;
const btn =
	"inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-semibold transition-colors disabled:opacity-40";

function posOf(cues: Cue[], live: { cueId: string; slide: number } | null) {
	if (!live) return null;
	const cue = cues.findIndex((c) => c.id === live.cueId);
	if (cue === -1) return null;
	return { cue, slide: cues[cue].slides.length ? live.slide : -1 };
}

export function PreachView({
	planId,
	title,
	when,
	cues,
	themes,
	initialMarks,
}: {
	planId: string;
	title: string;
	when: string;
	cues: Cue[];
	themes: Themes;
	initialMarks: Record<string, Annotations>;
}) {
	const { view, connected, send } = useRemote(planId);
	const list = useMemo(() => positions(cues), [cues]);
	const livePos = posOf(cues, view?.live ?? null);
	const [follow, setFollow] = useState(true);
	const [viewPos, setViewPos] = useState<Position | null>(
		() => list.find((p) => cues[p.cue].hasNotes) ?? list[0] ?? null,
	);
	const [size, setSize] = useState(26);
	const [light, setLight] = useState(true);
	const [tool, setTool] = useState<InkTool>("pen");
	const [color, setColor] = useState<string>(COLORS[0]);
	const [finger, setFinger] = useState(false);
	const [marks, setMarks] = useState<Record<string, AnnotationStroke[]>>(() =>
		Object.fromEntries(
			Object.entries(initialMarks).map(([k, v]) => [k, v.strokes]),
		),
	);
	const [saveNote, setSaveNote] = useState<string | null>(null);
	const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
	const scroller = useRef<HTMLDivElement>(null);

	// Follow the screen: whatever the Present computer shows, we show.
	const liveKey = livePos ? `${livePos.cue}:${livePos.slide}` : "";
	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed by position
	useEffect(() => {
		if (follow && livePos) setViewPos(livePos);
	}, [liveKey, follow]);
	// New step → top of the notes.
	const viewKey = viewPos ? `${viewPos.cue}:${viewPos.slide}` : "";
	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed by position
	useEffect(() => {
		scroller.current?.scrollTo({ top: 0 });
	}, [viewKey]);

	const go = useCallback(
		(by: 1 | -1) => {
			send({ kind: by === 1 ? "next" : "back" });
			setFollow(true);
			setViewPos((p) => step(list, livePos ?? p, by));
		},
		[send, list, livePos],
	);
	const jump = (p: Position) => {
		const cue = cues[p.cue];
		send({ kind: "goto", cueId: cue.id, slide: p.slide });
		setFollow(true);
		setViewPos(p);
	};

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (
				e.target instanceof HTMLElement &&
				e.target.closest("input,textarea,select")
			)
				return;
			if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) {
				e.preventDefault();
				go(1);
			} else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) {
				e.preventDefault();
				go(-1);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [go]);

	const saveMarks = (itemId: string, strokes: AnnotationStroke[]) => {
		clearTimeout(timers.current[itemId]);
		timers.current[itemId] = setTimeout(async () => {
			const r = await saveAnnotationsAction({
				planItemId: itemId,
				data: { strokes },
			}).catch(() => null);
			setSaveNote(r?.ok ? null : "Marks not saved — check the internet.");
		}, 1200);
	};
	const changeMarks = (
		itemId: string,
		fn: (s: AnnotationStroke[]) => AnnotationStroke[],
	) => {
		setMarks((m) => {
			const next = fn(m[itemId] ?? []);
			saveMarks(itemId, next);
			return { ...m, [itemId]: next };
		});
	};

	const cue = viewPos ? cues[viewPos.cue] : null;
	const slide =
		cue && viewPos && viewPos.slide >= 0 ? cue.slides[viewPos.slide] : null;
	const at = cue && viewPos ? `${cue.id}:${viewPos.slide}` : "";
	const nextPos = step(list, livePos, 1);
	const nextFrame = frameFor(cues, nextPos, "live", 0, { themes });
	const frame = view?.frame ?? EMPTY_FRAME;
	const isLive =
		!!livePos &&
		!!viewPos &&
		livePos.cue === viewPos.cue &&
		livePos.slide === viewPos.slide;
	const notes = slide?.notes ?? null;
	const i = indexOf(list, viewPos);

	return (
		<div className="flex h-dvh flex-col bg-[#0b0f12] text-white">
			<header className="flex flex-wrap items-center gap-2 border-white/10 border-b px-3 py-2">
				<Link
					href="/present"
					className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-white/80 hover:bg-white/10"
				>
					<ArrowLeft className="size-4" aria-hidden="true" />
					<span className="sr-only">Back</span>
					<HcMark className="h-5 w-auto text-[#0197B2]" title="" />
				</Link>
				<div className="min-w-0 flex-1">
					<p className="truncate font-semibold">Preach · {title}</p>
					<p className="truncate text-white/55 text-xs">{when}</p>
				</div>
				<span
					className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${connected ? "bg-emerald-500/15 text-emerald-300" : "bg-[#F5B841]/20 text-[#F5B841]"}`}
				>
					{connected ? (
						<Wifi className="size-3.5" aria-hidden="true" />
					) : (
						<WifiOff className="size-3.5" aria-hidden="true" />
					)}
					{connected
						? "Connected to Present"
						: "Present isn't open on the computer"}
				</span>
				<TimerBadge frame={frame} size="1.1rem" />
				<details className="relative">
					<summary
						className={`${btn} min-h-11 cursor-pointer list-none bg-white/10 px-4 text-sm`}
					>
						<Timer className="size-4" aria-hidden="true" />
						Timer
					</summary>
					<div className="absolute right-0 z-20 mt-2 flex w-56 flex-col gap-2 rounded-2xl bg-[#13202a] p-3 shadow-xl">
						{[25, 30, 35, 40].map((m) => (
							<button
								key={m}
								type="button"
								onClick={() =>
									send({ kind: "timer", action: "start", minutes: m })
								}
								className={`${btn} min-h-11 bg-[#016E82] text-sm`}
							>
								Start {m} min
							</button>
						))}
						<div className="grid grid-cols-2 gap-2">
							<button
								type="button"
								onClick={() =>
									send({
										kind: "timer",
										action: frame.timer?.endsAt === null ? "resume" : "pause",
									})
								}
								className={`${btn} min-h-11 bg-white/10 px-2 text-sm`}
							>
								{frame.timer?.endsAt === null ? "Go on" : "Pause"}
							</button>
							<button
								type="button"
								onClick={() => send({ kind: "timer", action: "reset" })}
								className={`${btn} min-h-11 bg-white/10 px-2 text-sm`}
							>
								Reset
							</button>
						</div>
					</div>
				</details>
			</header>

			<div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				{/* Notes */}
				<section
					aria-label="Your notes"
					className={`flex min-h-0 flex-col ${light ? "bg-[#F5EFE6] text-[#0B2E36]" : "bg-[#0B2E36] text-white"}`}
				>
					<div
						className={`flex flex-wrap items-center gap-2 border-b px-4 py-2 ${light ? "border-black/10" : "border-white/10"}`}
					>
						<p className="min-w-0 flex-1 truncate font-semibold">
							{cue?.title ?? "—"}
							{slide?.label ? (
								<span className="font-normal opacity-60"> · {slide.label}</span>
							) : null}
							{i >= 0 ? (
								<span className="font-normal opacity-50">
									{" "}
									· {i + 1}/{list.length}
								</span>
							) : null}
						</p>
						{isLive ? (
							<span className="inline-flex items-center gap-1 rounded-full bg-[#F26B4F] px-3 py-1 font-semibold text-white text-xs">
								<Radio className="size-3.5" aria-hidden="true" />
								On screen
							</span>
						) : (
							<button
								type="button"
								onClick={() => {
									setFollow(true);
									if (livePos) setViewPos(livePos);
								}}
								className="rounded-full bg-[#0197B2] px-3 py-1.5 font-semibold text-white text-xs"
							>
								Back to what's on screen
							</button>
						)}
					</div>
					<div
						ref={scroller}
						className="relative min-h-0 flex-1 overflow-y-auto"
					>
						<div className="relative min-h-full px-6 py-5">
							{slide?.text ? (
								<p
									className={`mb-4 whitespace-pre-line rounded-xl px-4 py-3 font-semibold text-sm ${light ? "bg-white/70" : "bg-white/10"}`}
								>
									<span className="mb-1 block font-bold text-[#0197B2] text-xs uppercase tracking-wide">
										On screen
									</span>
									{slide.text}
								</p>
							) : null}
							{notes ? (
								<p
									className="whitespace-pre-wrap font-serif"
									style={{ fontSize: size, lineHeight: 1.45 }}
								>
									{notes}
								</p>
							) : (
								<p
									className="opacity-60"
									style={{ fontSize: Math.round(size * 0.75) }}
								>
									{cue?.hasNotes
										? "No notes for this step."
										: slide?.text
											? "This item has no sermon notes — the words above are what's on screen."
											: "Nothing to read here. Tap Next when you're ready."}
								</p>
							)}
							{cue && at ? (
								<InkLayer
									at={at}
									strokes={marks[cue.id] ?? []}
									tool={tool}
									color={color}
									finger={finger}
									scroller={scroller}
									onStroke={(s) => changeMarks(cue.id, (list) => [...list, s])}
								/>
							) : null}
						</div>
					</div>
					<div
						className={`flex flex-wrap items-center gap-2 border-t px-3 py-2 ${light ? "border-black/10" : "border-white/10"}`}
					>
						{(
							[
								["pen", "Pen", PenLine],
								["highlight", "Highlighter", Highlighter],
							] as const
						).map(([k, label, Icon]) => (
							<button
								key={k}
								type="button"
								aria-pressed={tool === k}
								onClick={() => setTool(k)}
								className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold text-sm ${tool === k ? "bg-[#0197B2] text-white" : light ? "bg-black/5" : "bg-white/10"}`}
							>
								<Icon className="size-4" aria-hidden="true" />
								{label}
							</button>
						))}
						{COLORS.map((c) => (
							<button
								key={c}
								type="button"
								aria-label={`Colour ${c}`}
								aria-pressed={color === c}
								onClick={() => setColor(c)}
								className={`size-9 rounded-full border-2 ${color === c ? "border-[#0197B2] ring-2 ring-[#0197B2]/40" : "border-black/10"}`}
								style={{ background: c }}
							/>
						))}
						<button
							type="button"
							onClick={() =>
								cue &&
								changeMarks(cue.id, (l) => {
									const idx = l.map((s) => s.at).lastIndexOf(at);
									return idx === -1 ? l : l.filter((_, j) => j !== idx);
								})
							}
							className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm ${light ? "bg-black/5" : "bg-white/10"}`}
						>
							<Undo2 className="size-4" aria-hidden="true" />
							Undo
						</button>
						<button
							type="button"
							onClick={() =>
								cue && changeMarks(cue.id, (l) => l.filter((s) => s.at !== at))
							}
							className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm ${light ? "bg-black/5" : "bg-white/10"}`}
						>
							<Eraser className="size-4" aria-hidden="true" />
							Clear marks
						</button>
						<button
							type="button"
							aria-pressed={finger}
							onClick={() => setFinger((f) => !f)}
							className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm ${finger ? "bg-[#0197B2] text-white" : light ? "bg-black/5" : "bg-white/10"}`}
							title="Off: only the Apple Pencil draws and a finger scrolls"
						>
							<Hand className="size-4" aria-hidden="true" />
							Draw with finger
						</button>
						<span className="ml-auto flex items-center gap-1">
							<button
								type="button"
								aria-label="Smaller notes"
								onClick={() => setSize((s) => Math.max(16, s - 2))}
								className={`inline-flex size-11 items-center justify-center rounded-full ${light ? "bg-black/5" : "bg-white/10"}`}
							>
								<Minus className="size-4" aria-hidden="true" />
							</button>
							<button
								type="button"
								aria-label="Bigger notes"
								onClick={() => setSize((s) => Math.min(48, s + 2))}
								className={`inline-flex size-11 items-center justify-center rounded-full ${light ? "bg-black/5" : "bg-white/10"}`}
							>
								<Plus className="size-4" aria-hidden="true" />
							</button>
							<button
								type="button"
								aria-label={light ? "Dark notes" : "Light notes"}
								onClick={() => setLight((l) => !l)}
								className={`inline-flex size-11 items-center justify-center rounded-full ${light ? "bg-black/5" : "bg-white/10"}`}
							>
								{light ? (
									<Moon className="size-4" aria-hidden="true" />
								) : (
									<Sun className="size-4" aria-hidden="true" />
								)}
							</button>
						</span>
						{saveNote ? (
							<span className="w-full text-[#F26B4F] text-xs">{saveNote}</span>
						) : null}
					</div>
				</section>

				{/* What everyone sees */}
				<aside
					aria-label="Screen"
					className="flex min-h-0 flex-col gap-3 overflow-y-auto border-white/10 border-l p-3"
				>
					<div>
						<p className="mb-1 font-semibold text-[#F26B4F] text-xs uppercase tracking-wide">
							Everyone sees
						</p>
						<div className="aspect-video overflow-hidden rounded-xl ring-2 ring-[#F26B4F]/70">
							<ProjectorScreen preview frame={frame} />
						</div>
					</div>
					<div>
						<p className="mb-1 font-semibold text-white/60 text-xs uppercase tracking-wide">
							Up next
						</p>
						<div className="aspect-video overflow-hidden rounded-xl opacity-80 ring-1 ring-white/15">
							<ProjectorScreen preview frame={nextFrame} />
						</div>
					</div>
					<div className="grid grid-cols-[1fr_1.6fr] gap-2">
						<button
							type="button"
							onClick={() => go(-1)}
							className={`${btn} min-h-16 bg-white/10 text-lg`}
						>
							<ArrowLeft className="size-5" aria-hidden="true" />
							Back
						</button>
						<button
							type="button"
							onClick={() => go(1)}
							className={`${btn} min-h-16 bg-[#016E82] text-xl`}
						>
							Next
							<ArrowRight className="size-6" aria-hidden="true" />
						</button>
					</div>
					<ol className="flex flex-col gap-1">
						{list.map((p) => {
							const c = cues[p.cue];
							const s = p.slide >= 0 ? c.slides[p.slide] : null;
							const onAir =
								!!livePos && livePos.cue === p.cue && livePos.slide === p.slide;
							const looking =
								!!viewPos && viewPos.cue === p.cue && viewPos.slide === p.slide;
							return (
								<li key={`${p.cue}:${p.slide}`}>
									<div
										className={`flex items-stretch gap-1 rounded-xl ${looking ? "bg-white/10" : ""}`}
									>
										<button
											type="button"
											onClick={() => {
												setFollow(false);
												setViewPos(p);
											}}
											className="min-h-11 min-w-0 flex-1 px-3 py-2 text-left text-sm"
										>
											<span
												className={`mr-2 inline-block size-2 rounded-full ${onAir ? "bg-[#F26B4F]" : "bg-transparent"}`}
											/>
											<span className="font-medium">{c.title}</span>
											{s?.label ? (
												<span className="text-white/55"> · {s.label}</span>
											) : null}
											<span className="block truncate text-white/45 text-xs">
												{s?.text ||
													(c.hasNotes ? "Notes only" : (c.empty ?? ""))}
											</span>
										</button>
										<button
											type="button"
											onClick={() => jump(p)}
											className="rounded-xl px-3 font-semibold text-[#5fd4e6] text-xs hover:bg-white/10"
										>
											Show
										</button>
									</div>
								</li>
							);
						})}
					</ol>
				</aside>
			</div>
		</div>
	);
}
