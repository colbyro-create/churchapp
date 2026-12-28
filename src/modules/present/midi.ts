// Tracks link (docs/07 § 133): the multitracks / stems computer (e.g.
// Playback) sends MIDI cues and the slides follow — the same way churches
// wired ProPresenter. Pure: message parsing, the church's cue map, and
// which action a message means. The browser side is components/midi.ts.

import type { Mode } from "./frame";

export type MidiMsg =
	| { kind: "note"; ch: number; num: number; vel: number }
	| { kind: "pc"; ch: number; num: number }
	| { kind: "cc"; ch: number; num: number; val: number };

/** Read one MIDI message (bytes from the browser). Note-on velocity 0 and
 * note-off are ignored — a cue fires once, when the note starts. */
export function parseMidi(
	data: ArrayLike<number> | null | undefined,
): MidiMsg | null {
	if (!data || data.length < 2) return null;
	const status = data[0];
	const type = status & 0xf0;
	const ch = (status & 0x0f) + 1;
	const a = data[1] & 0x7f;
	const b = data.length > 2 ? data[2] & 0x7f : 0;
	if (type === 0x90 && b > 0) return { kind: "note", ch, num: a, vel: b };
	if (type === 0xc0) return { kind: "pc", ch, num: a };
	if (type === 0xb0) return { kind: "cc", ch, num: a, val: b };
	return null;
}

const NOTE_NAMES = [
	"C",
	"C#",
	"D",
	"D#",
	"E",
	"F",
	"F#",
	"G",
	"G#",
	"A",
	"A#",
	"B",
];

/** Note name the way Playback / Ableton show it (middle C = 60 = C3). */
export function noteName(num: number): string {
	return `${NOTE_NAMES[num % 12]}${Math.floor(num / 12) - 2}`;
}

export const PART_CUES = ["I", "V", "P", "C", "B", "T", "E"] as const;
export type PartCue = (typeof PART_CUES)[number];
export const PART_CUE_LABEL: Record<PartCue, string> = {
	I: "Intro",
	V: "Next verse",
	P: "Pre-chorus",
	C: "Chorus",
	B: "Bridge",
	T: "Tag",
	E: "Ending",
};

export type MidiAction =
	| { do: "next" }
	| { do: "prev" }
	| { do: "part"; key: PartCue }
	| { do: "verse"; n: number }
	| { do: "song"; n: number }
	| { do: "screen"; mode: Exclude<Mode, "live"> }
	| { do: "clearAll" }
	| { do: "macro"; id: string };

export const MIDI_ACTION_KINDS: { kind: MidiAction["do"]; label: string }[] = [
	{ kind: "next", label: "Next slide" },
	{ kind: "prev", label: "Back a slide" },
	{ kind: "part", label: "Go to a song part" },
	{ kind: "verse", label: "Go to verse number" },
	{ kind: "song", label: "Start song number" },
	{ kind: "screen", label: "Change the screen" },
	{ kind: "clearAll", label: "Clear everything" },
	{ kind: "macro", label: "Run a Show button" },
];

export type MidiWhen = { kind: "note" | "cc"; num: number };
export type MidiRule = { when: MidiWhen; action: MidiAction };

export type MidiSettings = {
	/** map: our cue list below. slides: note number = slide number in the
	 * song that's up (the old ProPresenter "trigger slide" way). */
	mode: "map" | "slides";
	/** Only listen on this channel (1–16), or every channel (null). */
	channel: number | null;
	/** Program change N starts song N (counting from 1 or from 0). */
	songsByProgram: boolean;
	/** "slides" mode and program-change songs count from 0 or 1. */
	firstNumber: 0 | 1;
	rules: MidiRule[];
};

export const MAX_MIDI_RULES = 64;

/** Our starter cue list: notes C1 (36) up. Easy to remember, and clear of
 * the notes drum pads and click tracks usually send. */
export const DEFAULT_MIDI_RULES: MidiRule[] = [
	{ when: { kind: "note", num: 36 }, action: { do: "next" } },
	{ when: { kind: "note", num: 37 }, action: { do: "prev" } },
	{ when: { kind: "note", num: 38 }, action: { do: "part", key: "I" } },
	{ when: { kind: "note", num: 39 }, action: { do: "part", key: "V" } },
	{ when: { kind: "note", num: 40 }, action: { do: "part", key: "P" } },
	{ when: { kind: "note", num: 41 }, action: { do: "part", key: "C" } },
	{ when: { kind: "note", num: 42 }, action: { do: "part", key: "B" } },
	{ when: { kind: "note", num: 43 }, action: { do: "part", key: "T" } },
	{ when: { kind: "note", num: 44 }, action: { do: "part", key: "E" } },
	{ when: { kind: "note", num: 45 }, action: { do: "screen", mode: "clear" } },
	{ when: { kind: "note", num: 46 }, action: { do: "screen", mode: "logo" } },
	{ when: { kind: "note", num: 47 }, action: { do: "screen", mode: "black" } },
	...[1, 2, 3, 4, 5, 6].map(
		(n): MidiRule => ({
			when: { kind: "note", num: 47 + n },
			action: { do: "verse", n },
		}),
	),
];

export const DEFAULT_MIDI: MidiSettings = {
	mode: "map",
	channel: null,
	songsByProgram: true,
	firstNumber: 1,
	rules: DEFAULT_MIDI_RULES,
};

const int = (v: unknown, lo: number, hi: number): number | null =>
	typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null;

function normalizeAction(raw: unknown): MidiAction | null {
	if (!raw || typeof raw !== "object") return null;
	const a = raw as Record<string, unknown>;
	switch (a.do) {
		case "next":
		case "prev":
		case "clearAll":
			return { do: a.do };
		case "part":
			return PART_CUES.includes(a.key as PartCue)
				? { do: "part", key: a.key as PartCue }
				: null;
		case "verse": {
			const n = int(a.n, 1, 9);
			return n ? { do: "verse", n } : null;
		}
		case "song": {
			const n = int(a.n, 1, 99);
			return n ? { do: "song", n } : null;
		}
		case "screen":
			return a.mode === "clear" || a.mode === "logo" || a.mode === "black"
				? { do: "screen", mode: a.mode }
				: null;
		case "macro":
			return typeof a.id === "string" && /^[a-z0-9-]{1,40}$/.test(a.id)
				? { do: "macro", id: a.id }
				: null;
		default:
			return null;
	}
}

/** Clean saved settings; nothing saved → the starter set. One rule per
 * note / controller (the first wins). */
export function normalizeMidi(raw: unknown): MidiSettings {
	if (!raw || typeof raw !== "object") return DEFAULT_MIDI;
	const r = raw as Record<string, unknown>;
	const seen = new Set<string>();
	const rules: MidiRule[] = [];
	for (const x of Array.isArray(r.rules) ? r.rules : []) {
		if (rules.length >= MAX_MIDI_RULES) break;
		if (!x || typeof x !== "object") continue;
		const w = (x as { when?: Record<string, unknown> }).when;
		const kind = w?.kind === "note" || w?.kind === "cc" ? w.kind : null;
		const num = int(w?.num, 0, 127);
		const action = normalizeAction((x as { action?: unknown }).action);
		if (!kind || num === null || !action) continue;
		const key = `${kind}:${num}`;
		if (seen.has(key)) continue;
		seen.add(key);
		rules.push({ when: { kind, num }, action });
	}
	return {
		mode: r.mode === "slides" ? "slides" : "map",
		channel: int(r.channel, 1, 16),
		songsByProgram: r.songsByProgram !== false,
		firstNumber: r.firstNumber === 0 ? 0 : 1,
		rules,
	};
}

/** What a message means with these settings (null = nothing). */
export function midiAction(s: MidiSettings, m: MidiMsg): MidiAction | null {
	if (s.channel !== null && m.ch !== s.channel) return null;
	if (m.kind === "pc") {
		if (!s.songsByProgram) return null;
		const n = m.num - s.firstNumber + 1;
		return n >= 1 ? { do: "song", n } : null;
	}
	if (m.kind === "cc" && m.val === 0) return null; // button let go
	const rule = s.rules.find(
		(r) => r.when.kind === m.kind && r.when.num === m.num,
	);
	if (rule) return rule.action;
	return null;
}

/** "slides" mode: which slide (0-based) a note picks, or null. */
export function midiSlide(s: MidiSettings, m: MidiMsg): number | null {
	if (s.mode !== "slides" || m.kind !== "note") return null;
	if (s.channel !== null && m.ch !== s.channel) return null;
	const i = m.num - s.firstNumber;
	return i >= 0 ? i : null;
}

export function describeMidi(m: MidiMsg | MidiWhen): string {
	if (m.kind === "note") return `Note ${m.num} (${noteName(m.num)})`;
	if (m.kind === "pc") return `Program change ${m.num}`;
	return `Controller ${m.num}`;
}

export function describeMidiAction(
	a: MidiAction,
	macroName?: (id: string) => string | undefined,
): string {
	switch (a.do) {
		case "next":
			return "Next slide";
		case "prev":
			return "Back a slide";
		case "part":
			return PART_CUE_LABEL[a.key];
		case "verse":
			return `Verse ${a.n}`;
		case "song":
			return `Song ${a.n}`;
		case "screen":
			return a.mode === "clear"
				? "Words off"
				: a.mode === "logo"
					? "Logo"
					: "Black";
		case "clearAll":
			return "Clear everything";
		case "macro":
			return `Button: ${macroName?.(a.id) ?? "(deleted)"}`;
	}
}

/** Index (in cues) of the Nth song of the service, counting from 1. */
export function nthSong(cues: { kind: string }[], n: number): number | null {
	let seen = 0;
	for (let i = 0; i < cues.length; i++) {
		if (cues[i].kind !== "song") continue;
		seen++;
		if (seen === n) return i;
	}
	return null;
}
