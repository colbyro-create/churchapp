// Heart City Present screens + screen setups (docs/07 § 132). Pure.
//
// A screen is one window the operator opens (projector, back wall, lobby,
// livestream …), with a name and a role. A screen setup decides what each
// screen shows right now — e.g. "Normal" or "Words off on the livestream".
// Everything is on unless a setup turns it off, so a new screen just works.

import type { Frame } from "./frame";

export const SCREEN_ROLES = ["audience", "stage", "stream", "lobby"] as const;
export type ScreenRole = (typeof SCREEN_ROLES)[number];
export const SCREEN_ROLE_LABEL: Record<ScreenRole, string> = {
	audience: "Room screen (words, pictures, videos)",
	stage: "Stage screen (for the band or pastor)",
	stream: "Livestream words (green background)",
	lobby: "Lobby (announcements loop)",
};

export const STAGE_LAYOUTS = ["singers", "band", "pastor"] as const;
export type StageLayout = (typeof STAGE_LAYOUTS)[number];
export const STAGE_LAYOUT_LABEL: Record<StageLayout, string> = {
	singers: "Singers — big words now, then what's next",
	band: "Band — song part, next part and band notes",
	pastor: "Pastor — big timer and clock, words small",
};

export const LAYERS = [
	"words",
	"backdrop",
	"media",
	"messages",
	"props",
] as const;
export type Layer = (typeof LAYERS)[number];
export const LAYER_LABEL: Record<Layer, string> = {
	words: "Words",
	backdrop: "Backgrounds",
	media: "Pictures & videos",
	messages: "Messages & countdown",
	props: "Props & corner logo",
};

export type ScreenConfig = {
	id: string;
	name: string;
	role: ScreenRole;
	/** Stage screens only. */
	layout: StageLayout;
	/** Livestream only: green (to key out) or black. */
	bg: "green" | "black";
};

export type ScreenSetup = {
	id: string;
	name: string;
	/** Screen id → layers turned off on that screen. */
	off: Record<string, Layer[]>;
};

export type ScreensData = { screens: ScreenConfig[]; setups: ScreenSetup[] };

export const MAX_SCREENS = 12;
export const MAX_SETUPS = 12;

export const DEFAULT_SCREENS: ScreenConfig[] = [
	{
		id: "projector",
		name: "Projector",
		role: "audience",
		layout: "singers",
		bg: "green",
	},
	{
		id: "stage",
		name: "Back wall",
		role: "stage",
		layout: "singers",
		bg: "green",
	},
	{ id: "lobby", name: "Lobby", role: "lobby", layout: "singers", bg: "green" },
	{
		id: "stream",
		name: "Livestream words",
		role: "stream",
		layout: "singers",
		bg: "green",
	},
];

export const DEFAULT_SETUPS: ScreenSetup[] = [
	{ id: "normal", name: "Normal", off: {} },
	{
		id: "no-stream-words",
		name: "Words off the livestream",
		off: { stream: ["words"] },
	},
	{
		id: "pictures-only",
		name: "Pictures only (no words)",
		off: { projector: ["words"] },
	},
];

export const DEFAULT_SCREENS_DATA: ScreensData = {
	screens: DEFAULT_SCREENS,
	setups: DEFAULT_SETUPS,
};

function pick<T extends string>(v: unknown, list: readonly T[], d: T): T {
	return typeof v === "string" && (list as readonly string[]).includes(v)
		? (v as T)
		: d;
}

const ID_RE = /^[a-z0-9-]{1,40}$/;

function cleanName(v: unknown, d: string): string {
	const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
	return (s || d).slice(0, 40);
}

/** Saved JSON → safe screens + setups (anything odd falls back). */
export function normalizeScreens(raw: unknown): ScreensData {
	const src =
		raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
	const seen = new Set<string>();
	const screens: ScreenConfig[] = [];
	if (Array.isArray(src.screens)) {
		for (const s of src.screens.slice(0, MAX_SCREENS)) {
			if (!s || typeof s !== "object") continue;
			const r = s as Record<string, unknown>;
			const id = typeof r.id === "string" ? r.id : "";
			if (!ID_RE.test(id) || seen.has(id)) continue;
			seen.add(id);
			screens.push({
				id,
				name: cleanName(r.name, "Screen"),
				role: pick(r.role, SCREEN_ROLES, "audience"),
				layout: pick(r.layout, STAGE_LAYOUTS, "singers"),
				bg: r.bg === "black" ? "black" : "green",
			});
		}
	}
	const finalScreens = screens.length ? screens : DEFAULT_SCREENS;
	const ids = new Set(finalScreens.map((s) => s.id));
	const setupIds = new Set<string>();
	const setups: ScreenSetup[] = [];
	if (Array.isArray(src.setups)) {
		for (const s of src.setups.slice(0, MAX_SETUPS)) {
			if (!s || typeof s !== "object") continue;
			const r = s as Record<string, unknown>;
			const id = typeof r.id === "string" ? r.id : "";
			if (!ID_RE.test(id) || setupIds.has(id)) continue;
			setupIds.add(id);
			const off: Record<string, Layer[]> = {};
			const rawOff =
				r.off && typeof r.off === "object"
					? (r.off as Record<string, unknown>)
					: {};
			for (const [sid, layers] of Object.entries(rawOff)) {
				if (!ids.has(sid) || !Array.isArray(layers)) continue;
				const list = LAYERS.filter((l) => layers.includes(l));
				if (list.length) off[sid] = list;
			}
			setups.push({ id, name: cleanName(r.name, "Setup"), off });
		}
	}
	return {
		screens: finalScreens,
		setups: setups.length
			? setups
			: screens.length
				? [{ id: "normal", name: "Normal", off: {} }]
				: DEFAULT_SETUPS,
	};
}

/** The window a screen opens in (the screen route reads these). */
export function screenKind(role: ScreenRole) {
	return role === "audience"
		? "projector"
		: role === "stage"
			? "stage"
			: role === "stream"
				? "stream"
				: "lobby";
}

export function screenUrl(planId: string, s: ScreenConfig): string {
	const q = new URLSearchParams({ s: s.id, name: s.name });
	if (s.role === "stage") q.set("layout", s.layout);
	if (s.role === "stream") q.set("bg", s.bg);
	return `/present/${planId}/screen/${screenKind(s.role)}?${q.toString()}`;
}

/** What one screen draws: the frame with its setup's layers taken off. */
export function frameForScreen(f: Frame, screenId: string | null): Frame {
	const off = (screenId ? (f.screenOff?.[screenId] ?? []) : []) as Layer[];
	if (!off.length) return f;
	const has = (l: Layer) => off.includes(l);
	return {
		...f,
		mode: has("words") && f.mode === "live" ? "clear" : f.mode,
		backdrop: has("backdrop") ? null : f.backdrop,
		showing: has("media") ? null : f.showing,
		message: has("messages") ? null : f.message,
		countdown: has("messages") ? null : f.countdown,
		props: has("props") ? [] : f.props,
		logoBug: has("props") ? false : f.logoBug,
	};
}

/** A fresh id for a new screen or setup from its name. */
export function newId(name: string, taken: string[]): string {
	const base =
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 30) || "item";
	let id = base;
	for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
	return id;
}
