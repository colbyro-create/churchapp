// Heart City Present (docs/07 § 125): what each screen shows right now.
// Pure — the operator works out a Frame and sends it to the projector and
// back-wall windows, which just draw it.

import type { Backdrop, Cue } from "./deck";
import type { Slide } from "./slides";

/** slide = -1: an item with no slides (backdrop only). */
export type Position = { cue: number; slide: number };

/**
 * live: the slide. clear: backdrop only (words off). logo: church logo.
 * black: nothing.
 */
export type Mode = "live" | "clear" | "logo" | "black";

export type Frame = {
	mode: Mode;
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
	slide: null,
	backdrop: null,
	credit: null,
	cueTitle: null,
	stageNote: null,
	next: null,
	nextTitle: null,
	seq: 0,
};

/** Every place Next/Back can land, in order. Section headings are skipped. */
export function positions(cues: Cue[]): Position[] {
	const out: Position[] = [];
	for (const [cue, c] of cues.entries()) {
		if (c.kind === "header") continue;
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

export function frameFor(
	cues: Cue[],
	p: Position | null,
	mode: Mode,
	seq: number,
): Frame {
	if (!p || !cues[p.cue]) return { ...EMPTY_FRAME, mode, seq };
	const cue = cues[p.cue];
	const slide = p.slide >= 0 ? (cue.slides[p.slide] ?? null) : null;
	const list = positions(cues);
	const i = indexOf(list, p);
	const n = i >= 0 ? list[i + 1] : undefined;
	const nextCue = n ? cues[n.cue] : null;
	return {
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
