// Heart City Present (docs/07 § 125): what each screen shows right now.
// Pure — the operator works out a Frame and sends it to the projector and
// back-wall windows, which just draw it.

import type { Backdrop, Cue, CueKind, MediaPlay } from "./deck";
import type { VideoEnd } from "./library-rules";
import type { Countdown, MessageBar, StageTimer } from "./overlays";
import type { Slide } from "./slides";
import { DEFAULT_THEMES, type Themes } from "./themes";

/** slide = -1: an item with no slides (backdrop only). */
export type Position = { cue: number; slide: number };

/**
 * live: the slide. clear: backdrop only (words off). logo: church logo.
 * black: nothing.
 */
export type Mode = "live" | "clear" | "logo" | "black";

/**
 * A picture/video or the announcements loop put on screen with Show
 * (docs/07 § 126). It covers the slide until it's cleared or Next is used.
 * `key` changes each time Show is pressed so the video starts again.
 */
export type Showing =
	| {
			kind: "media";
			media: MediaPlay;
			end: VideoEnd;
			key: number;
			/** Videos only: paused by the operator. */
			paused: boolean;
			/** Videos only: 0–1. */
			volume: number;
	  }
	| { kind: "loop"; key: number };

export type Frame = {
	mode: Mode;
	showing: Showing | null;
	/** docs/07 § 127 overlays — independent of the slide/showing layer. */
	countdown: Countdown | null;
	timer: StageTimer | null;
	message: MessageBar | null;
	/** See-through pictures over everything (Props folder). */
	props: Backdrop[];
	/** Small HC mark in the bottom-right corner. */
	logoBug: boolean;
	themes: Themes;
	/** Active screen setup (docs/07 § 132): screen id → layers turned off. */
	screenOff: Record<string, string[]>;
	/** A note only the stage screens show ("Repeat the chorus"). */
	stageMessage: { text: string; key: number } | null;
	cueKind: CueKind | null;
	/** The announcements loop (also drawn on the lobby screen). */
	announcements: Backdrop[];
	loopSeconds: number;
	slide: Slide | null;
	backdrop: Backdrop | null;
	credit: string | null;
	cueTitle: string | null;
	stageNote: string | null;
	next: Slide | null;
	/** Next item's title when the next slide starts a new item. */
	nextTitle: string | null;
	/** Bumps on every change so screens can fade. */
	seq: number;
};

export const EMPTY_FRAME: Frame = {
	mode: "logo",
	showing: null,
	countdown: null,
	timer: null,
	message: null,
	props: [],
	logoBug: false,
	themes: DEFAULT_THEMES,
	screenOff: {},
	stageMessage: null,
	cueKind: null,
	announcements: [],
	loopSeconds: 8,
	slide: null,
	backdrop: null,
	credit: null,
	cueTitle: null,
	stageNote: null,
	next: null,
	nextTitle: null,
	seq: 0,
};

/** Items put on screen with Ready → Show rather than Next. */
export function isShowCue(c: Cue): boolean {
	return !!c.media || c.loop;
}

/**
 * Every place Next/Back can land, in order. Section headings and
 * video/picture/loop items (Ready → Show) are skipped.
 */
export function positions(cues: Cue[]): Position[] {
	const out: Position[] = [];
	for (const [cue, c] of cues.entries()) {
		if (c.kind === "header" || isShowCue(c)) continue;
		if (c.slides.length === 0) out.push({ cue, slide: -1 });
		for (let slide = 0; slide < c.slides.length; slide++) {
			out.push({ cue, slide });
		}
	}
	return out;
}

export function indexOf(list: Position[], p: Position | null): number {
	if (!p) return -1;
	return list.findIndex((x) => x.cue === p.cue && x.slide === p.slide);
}

/** One step forward/back; stays put at the ends. */
export function step(
	list: Position[],
	p: Position | null,
	by: 1 | -1,
): Position | null {
	if (list.length === 0) return null;
	const i = indexOf(list, p);
	if (i === -1) return list[by === 1 ? 0 : list.length - 1];
	return list[Math.max(0, Math.min(list.length - 1, i + by))];
}

export type FrameExtras = {
	showing?: Showing | null;
	announcements?: Backdrop[];
	loopSeconds?: number;
	countdown?: Countdown | null;
	timer?: StageTimer | null;
	message?: MessageBar | null;
	props?: Backdrop[];
	logoBug?: boolean;
	themes?: Themes;
	screenOff?: Record<string, string[]>;
	stageMessage?: { text: string; key: number } | null;
};

export function frameFor(
	cues: Cue[],
	p: Position | null,
	mode: Mode,
	seq: number,
	extras: FrameExtras = {},
): Frame {
	const more = {
		showing: extras.showing ?? null,
		announcements: extras.announcements ?? [],
		loopSeconds: extras.loopSeconds ?? 8,
		countdown: extras.countdown ?? null,
		timer: extras.timer ?? null,
		message: extras.message ?? null,
		props: extras.props ?? [],
		logoBug: extras.logoBug ?? false,
		themes: extras.themes ?? DEFAULT_THEMES,
		screenOff: extras.screenOff ?? {},
		stageMessage: extras.stageMessage ?? null,
	};
	if (!p || !cues[p.cue]) return { ...EMPTY_FRAME, ...more, mode, seq };
	const cue = cues[p.cue];
	const slide = p.slide >= 0 ? (cue.slides[p.slide] ?? null) : null;
	const list = positions(cues);
	const i = indexOf(list, p);
	const n = i >= 0 ? list[i + 1] : undefined;
	const nextCue = n ? cues[n.cue] : null;
	return {
		...more,
		cueKind: cue.kind,
		mode,
		slide,
		backdrop: cue.backdrop,
		credit: p.slide === 0 ? cue.credit : null,
		cueTitle: cue.title,
		stageNote: cue.stageNote,
		next:
			n && nextCue && n.slide >= 0 ? (nextCue.slides[n.slide] ?? null) : null,
		nextTitle: n && n.cue !== p.cue && nextCue ? nextCue.title : null,
		seq,
	};
}

/** Text size for the projector: fewer, shorter lines → bigger words. */
export function fitClass(text: string): "xl" | "lg" | "md" | "sm" {
	const lines = text.split("\n");
	const longest = Math.max(0, ...lines.map((l) => l.length));
	const total = text.length;
	if (lines.length <= 2 && longest <= 32) return "xl";
	if (lines.length <= 4 && longest <= 44 && total <= 140) return "lg";
	if (total <= 260) return "md";
	return "sm";
}

/**
 * What the projector draws, in order of priority: black, logo, a shown
 * picture/video/loop, then the slide over its backdrop.
 */
export function projectorLayer(
	f: Frame,
): "black" | "logo" | "media" | "loop" | "slide" {
	if (f.mode === "black") return "black";
	if (f.mode === "logo") return "logo";
	if (f.showing?.kind === "media") return "media";
	if (f.showing?.kind === "loop") return "loop";
	return "slide";
}

/** Which loop item is up after `elapsed` seconds (pictures only; videos
 * advance when they end, so the screen drives those itself). */
export function loopIndex(
	count: number,
	elapsedSeconds: number,
	seconds: number,
): number {
	if (count <= 0) return 0;
	return Math.floor(Math.max(0, elapsedSeconds) / Math.max(1, seconds)) % count;
}
