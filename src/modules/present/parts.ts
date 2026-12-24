// Song parts on the operator screen (docs/07 § 128): one colour per kind
// of part (verse, chorus, bridge…) and one-key jumps — press C for the
// chorus, B for the bridge, V for the next verse, 1–9 for verse N. Pure.

import type { Cue } from "./deck";
import type { Position } from "./frame";

export type PartKind =
	| "verse"
	| "chorus"
	| "prechorus"
	| "bridge"
	| "tag"
	| "intro"
	| "ending"
	| "other";

/** What kind of part a label is ("Verse 2" → verse, "Pre-Chorus" → prechorus). */
export function partKind(label: string | null | undefined): PartKind {
	const l = (label ?? "").toLowerCase().replace(/[^a-z]/g, "");
	if (!l) return "other";
	if (l.startsWith("prechorus") || l.startsWith("pre")) return "prechorus";
	if (l.startsWith("verse") || l === "v") return "verse";
	if (l.startsWith("chorus") || l.startsWith("refrain")) return "chorus";
	if (l.startsWith("bridge")) return "bridge";
	if (l.startsWith("tag") || l.startsWith("vamp")) return "tag";
	if (l.startsWith("intro") || l.startsWith("instrumental")) return "intro";
	if (l.startsWith("ending") || l.startsWith("outro") || l.startsWith("end"))
		return "ending";
	return "other";
}

/** The key that jumps to a kind of part (null = no key). */
export const PART_KEY: Record<PartKind, string | null> = {
	verse: "V",
	chorus: "C",
	prechorus: "P",
	bridge: "B",
	tag: "T",
	intro: "I",
	ending: "E",
	other: null,
};

/** Label strip colours (brand: teal, coral, sunshine; plus two calm ones). */
export const PART_STYLE: Record<PartKind, { bg: string; fg: string }> = {
	verse: { bg: "#0197B2", fg: "#ffffff" },
	chorus: { bg: "#F26B4F", fg: "#ffffff" },
	prechorus: { bg: "#7C6CF0", fg: "#ffffff" },
	bridge: { bg: "#F5B841", fg: "#0B2E36" },
	tag: { bg: "#2F9E7A", fg: "#ffffff" },
	intro: { bg: "#3B5560", fg: "#ffffff" },
	ending: { bg: "#3B5560", fg: "#ffffff" },
	other: { bg: "#1D3A43", fg: "#ffffff" },
};

const KEY_TO_KIND = Object.fromEntries(
	Object.entries(PART_KEY)
		.filter(([, k]) => k)
		.map(([kind, k]) => [k as string, kind as PartKind]),
) as Record<string, PartKind>;

/** Verse number in a label ("Verse 3" → 3), or null. */
export function verseNumber(label: string | null | undefined): number | null {
	const m = /verse\s*(\d+)/i.exec(label ?? "");
	return m ? Number(m[1]) : null;
}

/**
 * Where a key press jumps, inside the song that's live (or being looked at).
 * Letters go to the *start* of the next part of that kind after the current
 * slide (wrapping to the first); digits go to the first slide of verse N.
 * Returns null when the key means nothing here.
 */
export function partJump(
	cues: Cue[],
	at: Position | null,
	key: string,
): Position | null {
	if (!at || at.cue < 0) return null;
	const cue = cues[at.cue];
	if (!cue || cue.slides.length === 0) return null;
	const k = key.toUpperCase();
	// Start of each part = a slide whose label differs from the one before.
	const starts = cue.slides
		.map((s, i) => ({ i, label: s.label }))
		.filter((s, i) => i === 0 || cue.slides[i - 1].label !== s.label);
	if (/^[1-9]$/.test(k)) {
		const n = Number(k);
		const hit = starts.find(
			(s) => partKind(s.label) === "verse" && verseNumber(s.label) === n,
		);
		return hit ? { cue: at.cue, slide: hit.i } : null;
	}
	const kind = KEY_TO_KIND[k];
	if (!kind) return null;
	const matches = starts.filter((s) => partKind(s.label) === kind);
	if (matches.length === 0) return null;
	const after = matches.find((s) => s.i > at.slide) ?? matches[0];
	return { cue: at.cue, slide: after.i };
}

/** True for the keys partJump understands (so the operator can claim them). */
export function isPartKey(key: string): boolean {
	return /^[1-9]$/.test(key) || key.toUpperCase() in KEY_TO_KIND;
}
