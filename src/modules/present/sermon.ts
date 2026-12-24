// Pastor's sermon notes (docs/07 § 127). Each step = one press of Next: what
// everyone sees ("screen", may be blank) + the preacher's own notes. Pure.

import type { Slide } from "./slides";

export type SermonStep = { screen: string; notes: string; ref: string };
export type Sermon = { steps: SermonStep[] };

export const MAX_STEPS = 80;
export const MAX_SCREEN = 600;
export const MAX_NOTES = 6000;

function text(v: unknown, max: number): string {
	return typeof v === "string" ? v.replace(/\r\n?/g, "\n").slice(0, max) : "";
}

/** Saved JSON (or a form's JSON string) → clean steps; empty steps dropped. */
export function normalizeSermon(raw: unknown): Sermon {
	let v = raw;
	if (typeof v === "string") {
		try {
			v = JSON.parse(v);
		} catch {
			return { steps: [] };
		}
	}
	const list =
		v && typeof v === "object" && Array.isArray((v as Sermon).steps)
			? (v as { steps: unknown[] }).steps
			: [];
	const steps: SermonStep[] = [];
	for (const s of list.slice(0, MAX_STEPS)) {
		if (!s || typeof s !== "object") continue;
		const o = s as Record<string, unknown>;
		const step = {
			screen: text(o.screen, MAX_SCREEN).trim(),
			notes: text(o.notes, MAX_NOTES).trimEnd(),
			ref: text(o.ref, 80).trim(),
		};
		if (step.screen || step.notes.trim()) steps.push(step);
	}
	return { steps };
}

/** One slide per step. A blank screen shows just the backdrop. */
export function sermonSlides(s: Sermon): Slide[] {
	return s.steps.map((st, i) => ({
		label: st.ref || `Point ${i + 1}`,
		text: st.screen,
		caption: st.ref && st.screen ? st.ref : null,
		notes: st.notes || null,
	}));
}
