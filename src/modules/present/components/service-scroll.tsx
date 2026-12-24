"use client";
// The whole service in one scroll (docs/07 § 128): every item's slides,
// grouped under the plan's headings, with coloured song parts. Tap a slide
// to put it on screen; pictures, videos and the loop get ready first.

import {
	BookOpen,
	Film,
	Megaphone,
	Music,
	Pencil,
	Play,
	Type,
} from "lucide-react";
import { memo } from "react";
import type { Backdrop, Cue } from "../deck";
import { frameFor, isShowCue, type Position } from "../frame";
import { PART_KEY, PART_STYLE, partKind } from "../parts";
import type { Themes } from "../themes";
import { BackdropPreview } from "./backdrop-tile";
import { ProjectorScreen } from "./screens";

export type ThumbSize = "s" | "m" | "l";
const MIN_WIDTH: Record<ThumbSize, string> = {
	s: "9.5rem",
	m: "13rem",
	l: "19rem",
};

const KIND_ICON = {
	song: Music,
	scripture: BookOpen,
	words: Type,
	header: Type,
} as const;

export const slideDomId = (cueId: string, slide: number) =>
	`slide-${cueId}-${slide}`;
export const cueDomId = (cueId: string) => `cue-${cueId}`;

type Props = {
	cues: Cue[];
	live: Position | null;
	themes: Themes;
	size: ThumbSize;
	announcements: Backdrop[];
	readyFrom: string | null;
	showingId: string | null;
	canEdit: boolean;
	onGo: (p: Position) => void;
	onReady: (cue: Cue) => void;
	onEdit: (cue: Cue) => void;
	/** Quick show (no plan): explain where things come from instead. */
	quick?: boolean;
};

export const ServiceScroll = memo(function ServiceScroll(p: Props) {
	if (p.cues.length === 0 && p.quick)
		return (
			<div className="flex flex-col gap-2 p-6 text-white/70">
				<p className="font-semibold text-lg text-white">
					Nothing planned — put up whatever you need.
				</p>
				<p>
					Tap a picture or video in the media strip below, then Show. Type words
					or look up a verse on the left. Countdown, message bar and logo are in
					the tools on the right.
				</p>
			</div>
		);
	if (p.cues.length === 0)
		return (
			<p className="p-6 text-white/60">
				This service has no items yet.
				{p.canEdit ? " Use + Add on the left to build it." : ""}
			</p>
		);
	return (
		<div className="flex flex-col pb-8">
			{p.cues.map((cue, ci) =>
				cue.kind === "header" ? (
					<h2
						key={cue.id}
						id={cueDomId(cue.id)}
						className="sticky top-0 z-10 scroll-mt-0 bg-[#016E82] px-4 py-2 font-bold font-heading text-base"
					>
						{cue.title}
					</h2>
				) : (
					<Item key={cue.id} cue={cue} ci={ci} {...p} />
				),
			)}
		</div>
	);
});

function Item({ cue, ci, ...p }: Props & { cue: Cue; ci: number }) {
	const Icon = cue.loop ? Megaphone : cue.media ? Film : KIND_ICON[cue.kind];
	const liveHere = p.live?.cue === ci;
	return (
		<section
			id={cueDomId(cue.id)}
			aria-label={cue.title}
			className="scroll-mt-10 border-white/5 border-b"
		>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#131c21] px-4 py-2">
				<Icon
					className={`size-4 shrink-0 ${liveHere ? "text-[#F26B4F]" : "text-white/50"}`}
					aria-hidden="true"
				/>
				<h3 className="font-semibold">{cue.title}</h3>
				{cue.detail ? (
					<span className="text-sm text-white/50">{cue.detail}</span>
				) : null}
				{cue.stageNote ? (
					<span className="text-[#F26B4F] text-sm">Band: {cue.stageNote}</span>
				) : null}
				{cue.advanceSeconds ? (
					<span className="rounded-full bg-[#0197B2]/25 px-2 py-0.5 text-[#5fd4e6] text-xs">
						Auto every {cue.advanceSeconds}s
					</span>
				) : null}
				{cue.missingParts.length ? (
					<span className="text-[#F5B841] text-sm">
						Missing: {cue.missingParts.join(", ")}
					</span>
				) : null}
				<span className="flex-1" />
				{p.canEdit ? (
					<button
						type="button"
						onClick={() => p.onEdit(cue)}
						className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 font-semibold text-sm hover:bg-white/15"
					>
						<Pencil className="size-3.5" aria-hidden="true" />
						Edit
					</button>
				) : null}
			</div>
			{isShowCue(cue) ? (
				<ShowTile cue={cue} {...p} />
			) : (
				<ol
					className="grid gap-2.5 px-4 py-3"
					style={{
						gridTemplateColumns: `repeat(auto-fill, minmax(${MIN_WIDTH[p.size]}, 1fr))`,
					}}
				>
					{(cue.slides.length ? cue.slides : [null]).map((s, i) => {
						const slide = s ? i : -1;
						const isLive = liveHere && p.live?.slide === slide;
						const kind = partKind(s?.label);
						const style = PART_STYLE[kind];
						const starts =
							!!s && (i === 0 || cue.slides[i - 1].label !== s.label);
						return (
							// biome-ignore lint/suspicious/noArrayIndexKey: slides have a fixed order
							<li key={i}>
								<button
									type="button"
									id={slideDomId(cue.id, slide)}
									onClick={() => p.onGo({ cue: ci, slide })}
									aria-current={isLive ? "true" : undefined}
									className={`block w-full scroll-my-24 overflow-hidden rounded-lg text-left outline-offset-2 ${isLive ? "outline outline-[3px] outline-[#F26B4F]" : "outline outline-1 outline-white/10 hover:outline-white/40"}`}
								>
									<div className="aspect-video">
										<ProjectorScreen
											preview
											frame={frameFor(p.cues, { cue: ci, slide }, "live", 0, {
												themes: p.themes,
											})}
										/>
									</div>
									<span
										className="flex items-center justify-between gap-2 px-2 py-0.5 font-semibold text-[11px]"
										style={
											s?.label
												? { background: style.bg, color: style.fg }
												: { background: "#1D3A43" }
										}
									>
										<span className="truncate">
											{s
												? `${i + 1} ${s.label ?? ""}`
												: (cue.empty ?? "Backdrop only")}
										</span>
										{starts && PART_KEY[kind] && cue.kind === "song" ? (
											<span className="rounded bg-black/20 px-1">
												{PART_KEY[kind]}
											</span>
										) : null}
									</span>
								</button>
							</li>
						);
					})}
				</ol>
			)}
		</section>
	);
}

function ShowTile({ cue, ...p }: Props & { cue: Cue }) {
	const first = cue.loop ? p.announcements[0] : cue.media;
	const isShowing =
		p.showingId !== null &&
		(cue.loop ? p.showingId === "loop" : p.showingId === cue.media?.id);
	const isReady = p.readyFrom === cue.id;
	return (
		<div className="flex flex-wrap items-center gap-4 px-4 py-3">
			<button
				type="button"
				onClick={() => p.onReady(cue)}
				className={`w-56 overflow-hidden rounded-lg ${isShowing ? "outline outline-[3px] outline-[#F26B4F]" : isReady ? "outline outline-[3px] outline-[#F5B841]" : "outline outline-1 outline-white/10 hover:outline-white/40"}`}
			>
				{first ? (
					<BackdropPreview b={first} play={false} className="rounded-none" />
				) : (
					<div className="flex aspect-video items-center justify-center bg-white/5 text-white/50 text-xs">
						The announcements loop is empty.
					</div>
				)}
			</button>
			<div className="flex flex-col gap-1 text-sm">
				<span className="text-white/60">
					{cue.loop
						? `${p.announcements.length} announcement slides, one after another`
						: cue.media?.kind === "video"
							? "Video with sound"
							: "Picture, full screen"}
				</span>
				{isShowing ? (
					<span className="font-semibold text-[#F26B4F]">On screen now</span>
				) : isReady ? (
					<span className="font-semibold text-[#F5B841]">
						Ready — press Show (Enter)
					</span>
				) : (
					<button
						type="button"
						onClick={() => p.onReady(cue)}
						className="inline-flex min-h-10 items-center gap-1.5 self-start rounded-full bg-white/10 px-4 font-semibold hover:bg-white/15"
					>
						<Play className="size-3.5" aria-hidden="true" />
						Get it ready
					</button>
				)}
			</div>
		</div>
	);
}
