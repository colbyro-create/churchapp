// Heart City Present Show buttons ("macros", docs/07 § 132). Pure.
//
// One big button does several things at once — "Walk-in" plays the
// announcements, "Sermon" jumps to the message and starts the timer. Show
// mode is just these buttons, the slides and Back / Next, so a volunteer can
// run Sunday without learning the whole app.

import type { Cue } from "./deck";
import { type Position, positions } from "./frame";
import { type Countdown, countdownEnd } from "./overlays";

export const MACRO_COLORS = ["teal", "coral", "sun", "deep"] as const;
export type MacroColor = (typeof MACRO_COLORS)[number];
export const MACRO_COLOR_LABEL: Record<MacroColor, string> = {
	teal: "Teal",
	coral: "Coral",
	sun: "Sunshine",
	deep: "Deep water",
};

export const GO_TARGETS = ["first", "firstSong", "sermon", "nextItem"] as const;
export type GoTarget = (typeof GO_TARGETS)[number];
export const GO_TARGET_LABEL: Record<GoTarget, string> = {
	first: "the start of the service",
	firstSong: "the first song",
	sermon: "the sermon",
	nextItem: "the next item",
};

export type MacroAction =
	| { do: "screen"; mode: "logo" | "black" | "clear" }
	| { do: "clearAll" }
	| { do: "loop" }
	/** minutes null = count down to the service start time. */
	| { do: "countdown"; minutes: number | null }
	| { do: "goto"; target: GoTarget }
	| { do: "setup"; setupId: string }
	| { do: "message"; text: string }
	| { do: "stage"; text: string }
	| { do: "timer"; minutes: number };

export const ACTION_KINDS = [
	"screen",
	"clearAll",
	"loop",
	"countdown",
	"goto",
	"setup",
	"message",
	"stage",
	"timer",
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
export const ACTION_KIND_LABEL: Record<ActionKind, string> = {
	screen: "Show the logo / black / background only",
	clearAll: "Clear everything",
	loop: "Play the announcements loop",
	countdown: "Start a countdown",
	goto: "Go to a part of the service",
	setup: "Switch screen setup",
	message: "Show a message on screen",
	stage: "Send a message to the stage",
	timer: "Start the sermon timer",
};

export type Macro = {
	id: string;
	name: string;
	color: MacroColor;
	actions: MacroAction[];
};

export const MAX_MACROS = 16;
export const MAX_ACTIONS = 8;

export const DEFAULT_MACROS: Macro[] = [
	{
		id: "walk-in",
		name: "Walk-in",
		color: "deep",
		actions: [{ do: "clearAll" }, { do: "loop" }],
	},
	{
		id: "countdown",
		name: "Countdown",
		color: "sun",
		actions: [{ do: "countdown", minutes: null }],
	},
	{
		id: "worship",
		name: "Worship",
		color: "teal",
		actions: [{ do: "goto", target: "firstSong" }],
	},
	{
		id: "prayer",
		name: "Prayer",
		color: "teal",
		actions: [{ do: "screen", mode: "clear" }],
	},
	{
		id: "sermon",
		name: "Sermon",
		color: "teal",
		actions: [
			{ do: "goto", target: "sermon" },
			{ do: "timer", minutes: 35 },
		],
	},
	{
		id: "end",
		name: "End of service",
		color: "coral",
		actions: [{ do: "clearAll" }, { do: "screen", mode: "logo" }],
	},
];

function text(v: unknown, max: number): string {
	return typeof v === "string"
		? v.replace(/\s+/g, " ").trim().slice(0, max)
		: "";
}

function minutes(v: unknown, d: number): number {
	const n = Number(v);
	return Number.isFinite(n) ? Math.min(180, Math.max(1, Math.round(n))) : d;
}

/** One saved action → a safe action, or null if it makes no sense. */
export function normalizeAction(raw: unknown): MacroAction | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Record<string, unknown>;
	switch (r.do) {
		case "screen":
			return {
				do: "screen",
				mode:
					r.mode === "black" ? "black" : r.mode === "clear" ? "clear" : "logo",
			};
		case "clearAll":
			return { do: "clearAll" };
		case "loop":
			return { do: "loop" };
		case "countdown":
			return {
				do: "countdown",
				minutes:
					r.minutes == null || r.minutes === "" ? null : minutes(r.minutes, 5),
			};
		case "goto":
			return {
				do: "goto",
				target: (GO_TARGETS as readonly unknown[]).includes(r.target)
					? (r.target as GoTarget)
					: "first",
			};
		case "setup": {
			const id = text(r.setupId, 40);
			return id ? { do: "setup", setupId: id } : null;
		}
		case "message":
		case "stage": {
			const t = text(r.text, 120);
			return t ? { do: r.do, text: t } : null;
		}
		case "timer":
			return { do: "timer", minutes: minutes(r.minutes, 35) };
		default:
			return null;
	}
}

/** Saved JSON → safe buttons; nothing saved yet = the starter set. */
export function normalizeMacros(raw: unknown): Macro[] {
	if (!Array.isArray(raw)) return DEFAULT_MACROS;
	const seen = new Set<string>();
	const out: Macro[] = [];
	for (const m of raw.slice(0, MAX_MACROS)) {
		if (!m || typeof m !== "object") continue;
		const r = m as Record<string, unknown>;
		const id = typeof r.id === "string" ? r.id : "";
		if (!/^[a-z0-9-]{1,40}$/.test(id) || seen.has(id)) continue;
		const name = text(r.name, 30);
		if (!name) continue;
		seen.add(id);
		const actions = Array.isArray(r.actions)
			? r.actions
					.slice(0, MAX_ACTIONS)
					.map(normalizeAction)
					.filter((a): a is MacroAction => a !== null)
			: [];
		out.push({
			id,
			name,
			color: (MACRO_COLORS as readonly unknown[]).includes(r.color)
				? (r.color as MacroColor)
				: "teal",
			actions,
		});
	}
	return out;
}

function isSermon(c: Cue): boolean {
	return !!c.hasNotes || /\b(sermon|message|preach)/i.test(c.title);
}

/** Where a "Go to …" action lands, or null if the service has no such item. */
export function macroTarget(
	cues: Cue[],
	target: GoTarget,
	current: Position | null,
): Position | null {
	const list = positions(cues);
	const firstOf = (test: (c: Cue) => boolean) =>
		list.find((p) => test(cues[p.cue])) ?? null;
	if (target === "first") return list[0] ?? null;
	if (target === "firstSong") return firstOf((c) => c.kind === "song");
	if (target === "sermon") return firstOf(isSermon);
	// Next item: the first slide of the next item after the live one.
	if (!current) return list[0] ?? null;
	return list.find((p) => p.cue > current.cue) ?? null;
}

/** Plain words for one action, for the button editor and tooltips. */
export function describeAction(
	a: MacroAction,
	setupName: (id: string) => string | null = () => null,
): string {
	switch (a.do) {
		case "screen":
			return a.mode === "logo"
				? "Show the logo"
				: a.mode === "black"
					? "Go black"
					: "Words off (background only)";
		case "clearAll":
			return "Clear everything";
		case "loop":
			return "Play the announcements loop";
		case "countdown":
			return a.minutes == null
				? "Count down to the service start"
				: `Count down ${a.minutes} min`;
		case "goto":
			return `Go to ${GO_TARGET_LABEL[a.target]}`;
		case "setup":
			return `Screens: ${setupName(a.setupId) ?? "a setup that was removed"}`;
		case "message":
			return `Message on screen: “${a.text}”`;
		case "stage":
			return `To the stage: “${a.text}”`;
		case "timer":
			return `Sermon timer ${a.minutes} min`;
	}
}

/**
 * The countdown a "Start a countdown" action makes. "To the service start"
 * falls back to 5 minutes when the start is past or more than 2 hours away
 * (e.g. testing on a weekday). At zero it just comes down.
 */
export function macroCountdown(
	minutesOrStart: number | null,
	startsAt: string,
	now: number,
): Countdown {
	const start = Date.parse(startsAt);
	const toStart =
		minutesOrStart == null &&
		Number.isFinite(start) &&
		start > now + 30_000 &&
		start - now <= 2 * 60 * 60_000;
	return {
		endsAt: toStart
			? start
			: countdownEnd({ minutes: minutesOrStart ?? 5 }, now),
		style: "big",
		label: "We'll begin in",
		atZero: "stay",
	};
}
