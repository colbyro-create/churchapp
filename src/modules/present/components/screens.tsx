"use client";
// The outputs of Heart City Present (docs/07 §§ 125–126): projector, back
// wall and lobby. Sizes use container units (cqw) so the same drawing works
// full screen and as a small preview on the operator screen.

import { useEffect, useRef, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import type { VideoStatus } from "../channel";
import type { Backdrop as BackdropFile } from "../deck";
import { type Frame, fitClass, projectorLayer, type Showing } from "../frame";
import { clockText } from "../library-rules";
import { countdownLeft, signedClock } from "../overlays";
import type { StageLayout } from "../screens";
import { type Theme, themeKindFor } from "../themes";
import { ProjectorOverlays, TimerBadge, useNow } from "./overlays";

/** Live-window extras: only the real projector plays sound and reports. */
export type ScreenLink = {
	seek: { key: number; t: number } | null;
	onStatus: (s: VideoStatus) => void;
};

const FIT: Record<ReturnType<typeof fitClass>, string> = {
	xl: "6.4cqw",
	lg: "5.2cqw",
	md: "4.2cqw",
	sm: "3.3cqw",
};

function Backdrop({ frame, preview }: { frame: Frame; preview?: boolean }) {
	const b = frame.backdrop;
	if (!b?.url || frame.mode === "black" || frame.mode === "logo") return null;
	if (b.kind === "video") {
		return (
			<video
				key={b.id}
				src={b.url}
				muted
				loop
				autoPlay={!preview}
				playsInline
				preload="auto"
				className="absolute inset-0 size-full object-cover"
			/>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: signed storage link
		<img
			key={b.id}
			src={b.url}
			alt=""
			className="absolute inset-0 size-full object-cover"
		/>
	);
}

function Logo() {
	return (
		<div className="absolute inset-0 flex items-center justify-center bg-[#0B2E36]">
			{/* Brand rule: teal mark on Deep Water. */}
			<div className="text-[#0197B2]" style={{ width: "30cqw" }}>
				<HcMark className="w-full" />
			</div>
		</div>
	);
}

/** A picture or image, filling the screen. */
function Still({ file }: { file: BackdropFile }) {
	return file.url ? (
		// biome-ignore lint/performance/noImgElement: signed storage link
		<img
			src={file.url}
			alt=""
			className="absolute inset-0 size-full bg-black object-contain"
		/>
	) : null;
}

/** A shown video (Ready → Show). Preview = first frame only, silent. */
function ShownVideo({
	showing,
	preview,
	link,
}: {
	showing: Extract<Showing, { kind: "media" }>;
	preview?: boolean;
	link?: ScreenLink;
}) {
	const ref = useRef<HTMLVideoElement>(null);
	const [ended, setEnded] = useState(false);
	const [blocked, setBlocked] = useState(false);
	const m = showing.media;
	const report = (over: Partial<VideoStatus> = {}) => {
		const v = ref.current;
		if (!v || !link) return;
		link.onStatus({
			key: showing.key,
			t: v.currentTime,
			duration: Number.isFinite(v.duration) ? v.duration : 0,
			paused: v.paused,
			ended: false,
			blocked,
			...over,
		});
	};
	// biome-ignore lint/correctness/useExhaustiveDependencies: new Show = start again
	useEffect(() => setEnded(false), [showing.key]);
	// Play / pause as the operator says. Sound may need a click first.
	// biome-ignore lint/correctness/useExhaustiveDependencies: report is stable enough
	useEffect(() => {
		const v = ref.current;
		if (!v || preview) return;
		v.volume = Math.max(0, Math.min(1, showing.volume));
		if (showing.paused) {
			v.pause();
			return;
		}
		v.muted = !m.sound;
		v.play().catch(() => {
			v.muted = true;
			setBlocked(true);
			v.play().catch(() => {});
			report({ blocked: true });
		});
	}, [showing.paused, showing.volume, showing.key, preview]);
	useEffect(() => {
		const v = ref.current;
		if (!v || !link?.seek || link.seek.key !== showing.key) return;
		v.currentTime = link.seek.t;
	}, [link?.seek, showing.key]);
	// Clicking the window unlocks sound if the browser held it back.
	useEffect(() => {
		if (!blocked || preview) return;
		const unlock = () => {
			const v = ref.current;
			if (!v) return;
			v.muted = !m.sound;
			setBlocked(false);
			report({ blocked: false });
		};
		window.addEventListener("pointerdown", unlock, { once: true });
		return () => window.removeEventListener("pointerdown", unlock);
	});
	if (ended && showing.end === "black") return null;
	if (ended && showing.end === "logo") return <Logo />;
	return (
		<video
			key={showing.key}
			ref={ref}
			src={m.url || undefined}
			muted={preview || !m.sound}
			loop={showing.end === "loop"}
			playsInline
			preload={preview ? "metadata" : "auto"}
			className="absolute inset-0 size-full bg-black object-contain"
			onTimeUpdate={() => report()}
			onLoadedMetadata={() => report()}
			onPause={() => report()}
			onPlay={() => report()}
			onEnded={() => {
				setEnded(true);
				report({ ended: true });
			}}
		/>
	);
}

/** The announcements loop: pictures for `seconds`, videos to the end. */
export function LoopPlayer({
	items,
	seconds,
	sound,
	preview,
	startKey,
}: {
	items: BackdropFile[];
	seconds: number;
	sound: boolean;
	preview?: boolean;
	startKey: number;
}) {
	const [i, setI] = useState(0);
	const count = items.length;
	// biome-ignore lint/correctness/useExhaustiveDependencies: restart on each Show
	useEffect(() => setI(0), [startKey, count]);
	const item = count ? items[i % count] : null;
	const itemId = item?.id;
	const itemKind = item?.kind;
	// biome-ignore lint/correctness/useExhaustiveDependencies: i restarts the timer per slide
	useEffect(() => {
		if (preview || !itemId || itemKind === "video") return;
		const t = setTimeout(
			() => setI((n) => (n + 1) % count),
			Math.max(3, seconds) * 1000,
		);
		return () => clearTimeout(t);
	}, [itemId, itemKind, preview, seconds, count, i]);
	if (!item) return <Logo />;
	if (item.kind === "image") {
		return (
			<div key={`${item.id}-${i}`} className="hc-present-fade absolute inset-0">
				<Still file={item} />
			</div>
		);
	}
	return (
		<video
			key={`${item.id}-${i}`}
			src={item.url || undefined}
			autoPlay={!preview}
			muted={preview || !sound}
			loop={count === 1}
			playsInline
			preload={preview ? "metadata" : "auto"}
			className="absolute inset-0 size-full bg-black object-contain"
			onEnded={() => setI((n) => (n + 1) % count)}
			onError={() => setI((n) => (n + 1) % count)}
		/>
	);
}

const FONT_CLASS: Record<Theme["font"], string> = {
	heading: "font-heading font-bold",
	body: "font-sans font-semibold",
	serif: "font-serif italic",
};
const PLACE_CLASS: Record<Theme["place"], string> = {
	middle: "justify-center",
	lower: "justify-end",
	top: "justify-start",
};

/** Text size in cqw for a theme's size % ("6.4cqw" × 1.1). */
function sized(base: string, pct: number): string {
	return `${(Number.parseFloat(base) * pct) / 100}cqw`;
}

/** Congregation projector: backdrop + big centred words, or a shown
 * picture / video / announcements loop on top. */
export function ProjectorScreen({
	frame,
	preview,
	link,
}: {
	frame: Frame;
	preview?: boolean;
	link?: ScreenLink;
}) {
	const layer = projectorLayer(frame);
	// A blank sermon step = just the backdrop.
	const words =
		layer === "slide" && frame.mode === "live" && frame.slide?.text
			? frame.slide
			: null;
	const theme = frame.themes[themeKindFor(frame.cueKind)];
	const band = theme.shade === "band";
	const shadow =
		theme.shade === "none" ? "none" : "0 0.25cqw 1.2cqw rgba(0,0,0,.85)";
	return (
		<div
			className="relative size-full overflow-hidden bg-black text-white"
			style={{ containerType: "size" }}
		>
			{layer === "slide" ? <Backdrop frame={frame} preview={preview} /> : null}
			{frame.mode === "logo" ? <Logo /> : null}
			{layer === "media" && frame.showing?.kind === "media" ? (
				frame.showing.media.kind === "video" ? (
					<ShownVideo showing={frame.showing} preview={preview} link={link} />
				) : (
					<div
						key={frame.showing.key}
						className="hc-present-fade absolute inset-0"
					>
						<Still file={frame.showing.media} />
					</div>
				)
			) : null}
			{layer === "loop" && frame.showing ? (
				<LoopPlayer
					items={frame.announcements}
					seconds={frame.loopSeconds}
					sound
					preview={preview}
					startKey={frame.showing.key}
				/>
			) : null}
			{words ? (
				<div
					key={frame.seq}
					className={`hc-present-fade absolute inset-0 flex flex-col items-center text-center ${PLACE_CLASS[theme.place]}`}
					style={{ padding: "6cqh 7cqw" }}
				>
					<p
						className={`whitespace-pre-line ${FONT_CLASS[theme.font]} ${theme.caps ? "uppercase" : ""}`}
						style={{
							fontSize: sized(
								FIT[fitClass(words.text)],
								theme.place === "lower" ? theme.size * 0.7 : theme.size,
							),
							lineHeight: 1.22,
							textShadow: shadow,
							...(band
								? {
										background: "rgba(0,0,0,.55)",
										padding: "1.5cqh 2.5cqw",
										borderRadius: "1cqw",
									}
								: {}),
						}}
					>
						{words.text}
					</p>
					{words.caption ? (
						<p
							className="font-semibold opacity-90"
							style={{
								fontSize: "2.4cqw",
								marginTop: "2.5cqh",
								textShadow: "0 0.2cqw 0.8cqw rgba(0,0,0,.85)",
							}}
						>
							{words.caption}
						</p>
					) : null}
				</div>
			) : null}
			{layer === "slide" && frame.mode === "live" && frame.credit ? (
				<p
					className="absolute inset-x-0 text-center opacity-80"
					style={{
						bottom: "2.5cqh",
						fontSize: "1.3cqw",
						textShadow: "0 0.1cqw 0.5cqw rgba(0,0,0,.9)",
					}}
				>
					{frame.credit}
				</p>
			) : null}
			<ProjectorOverlays frame={frame} />
		</div>
	);
}

function Clock() {
	const [now, setNow] = useState<Date | null>(null);
	useEffect(() => {
		setNow(new Date());
		const t = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(t);
	}, []);
	return (
		<span className="tabular-nums">
			{now
				? now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
				: ""}
		</span>
	);
}

function StageCountdown({ frame }: { frame: Frame }) {
	const now = useNow(!!frame.countdown);
	if (!frame.countdown || now === null) return null;
	return (
		<span className="rounded-lg bg-white/15 px-[0.6em] py-[0.3em] tabular-nums">
			{signedClock(countdownLeft(frame.countdown, now))}
		</span>
	);
}

/** What the back wall says while a picture / video / loop is up. */
function showingText(frame: Frame, status: VideoStatus | null): string | null {
	const s = frame.showing;
	if (!s || frame.mode === "black" || frame.mode === "logo") return null;
	if (s.kind === "loop") return "Announcements playing";
	if (s.media.kind === "image") return s.media.name;
	const live = status && status.key === s.key ? status : null;
	if (!live?.duration) return `Video · ${s.media.name}`;
	if (live.ended) return "Video finished";
	return `${clockText(live.duration - live.t)} left${s.paused ? " · paused" : ""}`;
}

/** A note only the stage sees ("Repeat the chorus"), big and bright. */
function StageNoteBar({ frame }: { frame: Frame }) {
	if (!frame.stageMessage) return null;
	return (
		<p
			key={frame.stageMessage.key}
			className="hc-present-fade rounded-xl bg-[#F5B841] text-center font-bold text-[#0B2E36]"
			style={{ fontSize: "4cqw", padding: "1.2cqh 2cqw", lineHeight: 1.15 }}
		>
			{frame.stageMessage.text}
		</p>
	);
}

/**
 * Stage screens (docs/07 §§ 125, 132). Three layouts:
 * singers — words now, what's next; band — song part, next part, band
 * note; pastor — big timer and clock with the words small.
 */
export function StageScreen({
	frame,
	status = null,
	layout = "singers",
}: {
	frame: Frame;
	status?: VideoStatus | null;
	layout?: StageLayout;
}) {
	const showing = showingText(frame, status);
	const now = frame.mode === "black" || showing ? null : frame.slide;
	const idle =
		showing ??
		(frame.mode === "black"
			? "Screen is black"
			: frame.mode === "logo"
				? "Logo on screen"
				: "—");
	if (layout === "pastor")
		return <PastorStage frame={frame} now={now} idle={idle} />;
	if (layout === "band")
		return <BandStage frame={frame} now={now} idle={idle} />;
	return (
		<div
			className="relative flex size-full flex-col overflow-hidden bg-black text-white"
			style={{ containerType: "size", padding: "2.5cqh 3cqw", gap: "2cqh" }}
		>
			<div
				className="flex items-center justify-between gap-4 text-white/70"
				style={{ fontSize: "2.2cqw" }}
			>
				<span className="min-w-0 truncate font-semibold text-white">
					{frame.cueTitle ?? "Heart City Present"}
					{frame.slide?.label ? (
						<span className="font-normal text-white/60">
							{" "}
							· {frame.slide.label}
						</span>
					) : null}
				</span>
				<span className="flex shrink-0 items-center gap-[1.5cqw] font-semibold text-white">
					<StageCountdown frame={frame} />
					<TimerBadge frame={frame} size="3.2cqw" />
					<Clock />
				</span>
			</div>
			<StageNoteBar frame={frame} />
			{frame.message ? (
				<p
					className="rounded-lg bg-[#0197B2] font-semibold text-white"
					style={{ fontSize: "2cqw", padding: "0.8cqh 1.5cqw" }}
				>
					On screen: {frame.message.text}
				</p>
			) : null}
			{frame.stageNote ? (
				<p
					className="rounded-lg bg-[#F26B4F] font-semibold text-white"
					style={{ fontSize: "2.2cqw", padding: "0.8cqh 1.5cqw" }}
				>
					{frame.stageNote}
				</p>
			) : null}
			<div className="flex min-h-0 flex-[3] items-center">
				<p
					className="whitespace-pre-line font-bold font-heading"
					style={{
						fontSize: now ? "5cqw" : showing ? "6cqw" : "3cqw",
						lineHeight: 1.18,
					}}
				>
					{now?.text ?? idle}
				</p>
			</div>
			<NextBlock frame={frame} size="3.4cqw" />
		</div>
	);
}

function NextBlock({ frame, size }: { frame: Frame; size: string }) {
	return (
		<div
			className="flex min-h-0 flex-[2] flex-col border-white/20 border-t"
			style={{ paddingTop: "1.5cqh", gap: "1cqh" }}
		>
			<span
				className="font-bold text-[#F5B841] uppercase tracking-wide"
				style={{ fontSize: "1.8cqw" }}
			>
				Next{frame.nextTitle ? ` · ${frame.nextTitle}` : ""}
				{frame.next?.label ? ` · ${frame.next.label}` : ""}
			</span>
			<p
				className="whitespace-pre-line text-white/75"
				style={{ fontSize: size, lineHeight: 1.2 }}
			>
				{frame.next?.text ?? (frame.nextTitle ? "" : "End of the service")}
			</p>
		</div>
	);
}

type StageProps = {
	frame: Frame;
	now: Frame["slide"];
	idle: string;
};

/** Band: which part we're in and which comes next, plus the band note. */
function BandStage({ frame, now, idle }: StageProps) {
	return (
		<div
			className="relative flex size-full flex-col overflow-hidden bg-black text-white"
			style={{ containerType: "size", padding: "2.5cqh 3cqw", gap: "2cqh" }}
		>
			<div
				className="flex items-center justify-between gap-4"
				style={{ fontSize: "2.4cqw" }}
			>
				<span className="min-w-0 truncate font-semibold">
					{frame.cueTitle ?? "Heart City Present"}
				</span>
				<span className="flex shrink-0 items-center gap-[1.5cqw] font-semibold">
					<StageCountdown frame={frame} />
					<TimerBadge frame={frame} size="3.2cqw" />
					<Clock />
				</span>
			</div>
			<StageNoteBar frame={frame} />
			<div className="grid min-h-0 grid-cols-2" style={{ gap: "2cqw" }}>
				<div
					className="rounded-2xl bg-[#0197B2]"
					style={{ padding: "2cqh 2cqw" }}
				>
					<p
						className="font-semibold opacity-80"
						style={{ fontSize: "1.8cqw" }}
					>
						Now
					</p>
					<p
						className="font-bold font-heading"
						style={{ fontSize: "6cqw", lineHeight: 1.05 }}
					>
						{now ? (now.label ?? "Words") : "—"}
					</p>
				</div>
				<div
					className="rounded-2xl bg-white/10"
					style={{ padding: "2cqh 2cqw" }}
				>
					<p
						className="font-semibold text-[#F5B841]"
						style={{ fontSize: "1.8cqw" }}
					>
						Next{frame.nextTitle ? ` · ${frame.nextTitle}` : ""}
					</p>
					<p
						className="font-bold font-heading"
						style={{ fontSize: "6cqw", lineHeight: 1.05 }}
					>
						{frame.next?.label ?? (frame.nextTitle ? "New item" : "End")}
					</p>
				</div>
			</div>
			{frame.stageNote ? (
				<p
					className="rounded-xl bg-[#F26B4F] font-bold"
					style={{ fontSize: "3.2cqw", padding: "1cqh 2cqw" }}
				>
					{frame.stageNote}
				</p>
			) : null}
			<p
				className="min-h-0 flex-1 overflow-hidden whitespace-pre-line text-white/80"
				style={{ fontSize: "3.2cqw", lineHeight: 1.2 }}
			>
				{now?.text ?? idle}
			</p>
		</div>
	);
}

/** Pastor: time first — the sermon timer (or clock) fills the screen. */
function PastorStage({ frame, now, idle }: StageProps) {
	return (
		<div
			className="relative flex size-full flex-col overflow-hidden bg-black text-white"
			style={{ containerType: "size", padding: "2.5cqh 3cqw", gap: "2cqh" }}
		>
			<StageNoteBar frame={frame} />
			<div
				className="flex min-h-0 flex-1 flex-col items-center justify-center"
				style={{ gap: "1cqh" }}
			>
				{frame.timer ? (
					<TimerBadge frame={frame} size="16cqw" />
				) : (
					<span
						className="font-bold font-heading"
						style={{ fontSize: "16cqw", lineHeight: 1 }}
					>
						<Clock />
					</span>
				)}
				<span
					className="flex items-center gap-[2cqw] text-white/70"
					style={{ fontSize: "3cqw" }}
				>
					{frame.timer ? <Clock /> : null}
					<StageCountdown frame={frame} />
				</span>
			</div>
			{frame.message ? (
				<p
					className="rounded-lg bg-[#0197B2] font-semibold"
					style={{ fontSize: "2.2cqw", padding: "0.8cqh 1.5cqw" }}
				>
					On screen: {frame.message.text}
				</p>
			) : null}
			<div
				className="border-white/20 border-t"
				style={{ paddingTop: "1.5cqh" }}
			>
				<p className="truncate text-white/60" style={{ fontSize: "2cqw" }}>
					{frame.cueTitle ?? "On screen"}
				</p>
				<p
					className="line-clamp-3 whitespace-pre-line font-semibold"
					style={{ fontSize: "3.4cqw", lineHeight: 1.2 }}
				>
					{now?.text ?? idle}
				</p>
			</div>
		</div>
	);
}

/** Lobby screen: the announcements loop, silent, all the time. */
export function LobbyScreen({ frame }: { frame: Frame }) {
	return (
		<div
			className="relative size-full overflow-hidden bg-black text-white"
			style={{ containerType: "size" }}
		>
			<LoopPlayer
				items={frame.announcements}
				seconds={frame.loopSeconds}
				sound={false}
				startKey={0}
			/>
		</div>
	);
}

/**
 * Livestream lower third (docs/07 § 127): the words in a band along the
 * bottom over solid green (or black) so the video switcher can key the
 * background out. Videos, pictures and the loop are left to the camera.
 */
export function StreamScreen({
	frame,
	bg = "green",
}: {
	frame: Frame;
	bg?: "green" | "black";
}) {
	const words =
		frame.mode === "live" &&
		projectorLayer(frame) === "slide" &&
		frame.slide?.text
			? frame.slide
			: null;
	return (
		<div
			className="relative size-full overflow-hidden text-white"
			style={{
				containerType: "size",
				background: bg === "green" ? "#00B140" : "#000",
			}}
		>
			{words ? (
				<div
					key={frame.seq}
					className="hc-present-fade absolute inset-x-0 bottom-0 flex flex-col items-center bg-[#0B2E36]/90 text-center"
					style={{ padding: "2.2cqh 6cqw 3cqh", gap: "0.8cqh" }}
				>
					<p
						className="whitespace-pre-line font-bold font-heading"
						style={{ fontSize: "3.1cqw", lineHeight: 1.2 }}
					>
						{words.text}
					</p>
					{words.caption ? (
						<p
							className="font-semibold text-[#5fd4e6]"
							style={{ fontSize: "1.7cqw" }}
						>
							{words.caption}
						</p>
					) : null}
				</div>
			) : null}
			{frame.message ? (
				<div
					className="absolute inset-x-0 top-0 bg-[#0B2E36]/90 text-center font-bold"
					style={{ padding: "1.2cqh 3cqw", fontSize: "2.2cqw" }}
				>
					{frame.message.text}
				</div>
			) : null}
		</div>
	);
}
