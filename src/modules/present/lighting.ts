// Production → Lighting (docs/07 § 162): Sunday lights from the browser.
// A USB DMX box (Enttec DMX USB Pro, or an "Open DMX" style cable) plugs into
// the Sunday computer; Chrome / Edge talk to it with Web Serial
// (components/dmx.ts). This file is pure: the church's lights (fixtures),
// saved looks, turning levels into the 512 DMX channels, cross-fades and the
// bytes each box wants.

import { z } from "zod";

export const UNIVERSE = 512;

export const FIXTURE_KINDS = [
	"dimmer",
	"rgb",
	"rgbw",
	"drgb",
	"drgbw",
	"mover",
	"haze",
] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];

export const KIND_LABEL: Record<FixtureKind, string> = {
	dimmer: "Dimmer (1 channel)",
	rgb: "Colour light — Red, Green, Blue (3 channels)",
	rgbw: "Colour light — Red, Green, Blue, White (4 channels)",
	drgb: "Colour light — Dimmer, Red, Green, Blue (4 channels)",
	drgbw: "Colour light — Dimmer, Red, Green, Blue, White (5 channels)",
	mover: "Moving light — Pan, Tilt, Dimmer, Red, Green, Blue (6 channels)",
	haze: "Haze machine (1 channel)",
};

const CHANNELS: Record<FixtureKind, number> = {
	dimmer: 1,
	rgb: 3,
	rgbw: 4,
	drgb: 4,
	drgbw: 5,
	mover: 6,
	haze: 1,
};

export function channelCount(kind: FixtureKind): number {
	return CHANNELS[kind];
}

export function hasColour(kind: FixtureKind): boolean {
	return kind !== "dimmer" && kind !== "haze";
}

/** Lights that can be aimed (docs/07 § 163). */
export function isMover(kind: FixtureKind): boolean {
	return kind === "mover";
}

/** Size of the room picture on HC Lights; light positions use these units. */
export const ROOM_W = 900;
export const ROOM_H = 720;

export type Fixture = {
	id: string;
	name: string;
	/** First DMX channel, 1–512 (the number set on the light itself). */
	address: number;
	kind: FixtureKind;
	/** Optional heading on the console, e.g. "Stage" or "House". */
	group: string;
	/** Spot on the HC Lights room picture (0–ROOM_W, 0–ROOM_H); unset = not placed. */
	x?: number;
	y?: number;
};

/** Moves a light can make on its own (docs/07 § 163). */
export const EFFECTS = ["solid", "fade", "pulse", "strobe", "chase"] as const;
export type Effect = (typeof EFFECTS)[number];
export const EFFECT_LABEL: Record<Effect, string> = {
	solid: "Solid",
	fade: "Fade",
	pulse: "Pulse",
	strobe: "Strobe",
	chase: "Chase",
};

/**
 * One light's setting: brightness 0–100 and a colour (ignored by dimmers).
 * Optional: a move (fx) with its speed (sp, 0–100) and, for moving lights,
 * where it points on the aim picture (ax across, ay down, each 0–100).
 */
export type Level = {
	i: number;
	c: string;
	fx?: Effect;
	sp?: number;
	ax?: number;
	ay?: number;
};

/** A saved place for moving lights to point ("Back wall", "Crowd"…). */
export type Spot = {
	id: string;
	name: string;
	aims: Record<string, { ax: number; ay: number }>;
};

export type Look = {
	id: string;
	name: string;
	/** Button colour on the console. */
	color: string;
	/** Seconds to fade into this look. */
	fade: number;
	/** Lights missing here are off in this look. */
	levels: Record<string, Level>;
};

export type LightingSettings = {
	fixtures: Fixture[];
	looks: Look[];
	spots: Spot[];
};

export const MAX_FIXTURES = 96;
export const MAX_SPOTS = 40;
export const MAX_LOOKS = 60;
export const MAX_FADE = 30;

const HEX = /^#[0-9a-f]{6}$/i;
const idSchema = z.string().trim().min(1).max(40);

export const fixtureSchema = z.object({
	id: idSchema,
	name: z.string().trim().min(1, "Give each light a name.").max(40),
	address: z.coerce.number().int().min(1).max(UNIVERSE),
	kind: z.enum(FIXTURE_KINDS),
	group: z.string().trim().max(30).default(""),
	x: z.number().min(0).max(ROOM_W).optional(),
	y: z.number().min(0).max(ROOM_H).optional(),
});

const pct = z.coerce.number().min(0).max(100);

export const levelSchema = z.object({
	i: pct,
	c: z.string().regex(HEX).default("#ffffff"),
	fx: z.enum(EFFECTS).optional(),
	sp: pct.optional(),
	ax: pct.optional(),
	ay: pct.optional(),
});

export const spotSchema = z.object({
	id: idSchema,
	name: z.string().trim().min(1, "Give the spot a name.").max(30),
	aims: z.record(z.string(), z.object({ ax: pct, ay: pct })).default({}),
});
export const spotsInputSchema = z.object({
	spots: z.array(spotSchema).max(MAX_SPOTS),
});

export const lookSchema = z.object({
	id: idSchema,
	name: z.string().trim().min(1, "Give the look a name.").max(40),
	color: z.string().regex(HEX).default("#0197b2"),
	fade: z.coerce.number().min(0).max(MAX_FADE).default(2),
	levels: z.record(z.string(), levelSchema).default({}),
});

export const fixturesInputSchema = z.object({
	fixtures: z.array(fixtureSchema).max(MAX_FIXTURES),
});
export const looksInputSchema = z.object({
	looks: z.array(lookSchema).max(MAX_LOOKS),
});

const round = (n: number, step = 1) => Math.round(n / step) * step;

/** Whatever is stored → clean settings (bad rows dropped, values clamped). */
export function normalizeLighting(raw: unknown): LightingSettings {
	const obj = (raw && typeof raw === "object" ? raw : {}) as {
		fixtures?: unknown;
		looks?: unknown;
		spots?: unknown;
	};
	const fixtures: Fixture[] = [];
	const seen = new Set<string>();
	for (const f of Array.isArray(obj.fixtures) ? obj.fixtures : []) {
		const r = fixtureSchema.safeParse(f);
		if (!r.success || seen.has(r.data.id)) continue;
		seen.add(r.data.id);
		fixtures.push(r.data);
		if (fixtures.length >= MAX_FIXTURES) break;
	}
	const looks: Look[] = [];
	const lookIds = new Set<string>();
	for (const l of Array.isArray(obj.looks) ? obj.looks : []) {
		const r = lookSchema.safeParse(l);
		if (!r.success || lookIds.has(r.data.id)) continue;
		lookIds.add(r.data.id);
		looks.push(cleanLook(r.data, seen));
		if (looks.length >= MAX_LOOKS) break;
	}
	const spots: Spot[] = [];
	const spotIds = new Set<string>();
	for (const sp of Array.isArray(obj.spots) ? obj.spots : []) {
		const r = spotSchema.safeParse(sp);
		if (!r.success || spotIds.has(r.data.id)) continue;
		spotIds.add(r.data.id);
		spots.push(cleanSpot(r.data, seen));
		if (spots.length >= MAX_SPOTS) break;
	}
	return { fixtures, looks, spots };
}

/** Keep only aims for lights that still exist. */
export function cleanSpot(spot: Spot, fixtureIds: Set<string>): Spot {
	const aims: Spot["aims"] = {};
	for (const [id, a] of Object.entries(spot.aims)) {
		if (fixtureIds.has(id)) aims[id] = { ax: round(a.ax), ay: round(a.ay) };
	}
	return { ...spot, aims };
}

/** A level with numbers rounded and empty extras dropped. */
export function cleanLevel(lv: Level): Level {
	const out: Level = { i: round(lv.i), c: lv.c.toLowerCase() };
	if (lv.fx && lv.fx !== "solid") out.fx = lv.fx;
	if (out.fx && lv.sp != null) out.sp = round(lv.sp);
	if (lv.ax != null) out.ax = round(lv.ax);
	if (lv.ay != null) out.ay = round(lv.ay);
	return out;
}

/** Keep only levels for lights that still exist; round the numbers. */
export function cleanLook(look: Look, fixtureIds: Set<string>): Look {
	const levels: Record<string, Level> = {};
	for (const [id, lv] of Object.entries(look.levels)) {
		if (!fixtureIds.has(id)) continue;
		levels[id] = cleanLevel(lv);
	}
	return {
		...look,
		color: look.color.toLowerCase(),
		fade: round(look.fade, 0.5),
		levels,
	};
}

/** Lights whose channels run into each other or past channel 512. */
export function patchProblems(fixtures: Fixture[]): string[] {
	const out: string[] = [];
	const sorted = [...fixtures].sort((a, b) => a.address - b.address);
	for (const f of sorted) {
		const last = f.address + channelCount(f.kind) - 1;
		if (last > UNIVERSE) out.push(`${f.name} runs past channel ${UNIVERSE}.`);
	}
	for (let i = 0; i < sorted.length; i++) {
		const a = sorted[i];
		const aEnd = a.address + channelCount(a.kind) - 1;
		for (let j = i + 1; j < sorted.length; j++) {
			const b = sorted[j];
			if (b.address > aEnd) break;
			out.push(`${a.name} and ${b.name} share channel ${b.address}.`);
		}
	}
	return out;
}

/** First free channel after the lights already set up. */
export function nextAddress(fixtures: Fixture[], kind: FixtureKind): number {
	let next = 1;
	for (const f of fixtures) {
		next = Math.max(next, f.address + channelCount(f.kind));
	}
	return next + channelCount(kind) - 1 > UNIVERSE ? 1 : next;
}

export function hexToRgb(hex: string): [number, number, number] {
	if (!HEX.test(hex)) return [255, 255, 255];
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * The channel values one light gets. Brightness and the master scale
 * everything; lights with a white channel take the shared part of the
 * colour as white (so "white" uses the white LEDs).
 */
export function fixtureValues(
	kind: FixtureKind,
	level: Level | undefined,
	master = 100,
): number[] {
	const scale = (level ? level.i / 100 : 0) * (master / 100);
	const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
	if (kind === "dimmer") return [byte(255 * scale)];
	// Haze ignores master and blackout: it is not a light.
	if (kind === "haze") return [byte(255 * (level ? level.i / 100 : 0))];
	if (kind === "mover") {
		const [pan, tilt] = aimToPanTilt(level?.ax ?? 50, level?.ay ?? 35);
		const [r, g, b] = scale > 0 ? hexToRgb(level?.c ?? "#ffffff") : [0, 0, 0];
		return [pan, tilt, byte(255 * scale), r, g, b];
	}
	// Off = every channel 0, even on lights with their own dimmer channel.
	const [r, g, b] = scale > 0 ? hexToRgb(level?.c ?? "#ffffff") : [0, 0, 0];
	if (kind === "rgb") return [r, g, b].map((v) => byte(v * scale));
	if (kind === "drgb") return [byte(255 * scale), r, g, b];
	const w = Math.min(r, g, b);
	const rgbw = [r - w, g - w, b - w, w];
	if (kind === "rgbw") return rgbw.map((v) => byte(v * scale));
	return [byte(255 * scale), ...rgbw];
}

/** All 512 channels for these levels (index 0 = channel 1). */
export function buildFrame(
	fixtures: Fixture[],
	levels: Record<string, Level>,
	master = 100,
	blackout = false,
): Uint8Array {
	const frame = new Uint8Array(UNIVERSE);
	// Blackout = no light, but moving lights hold their aim and haze keeps
	// running, so nothing swings round when the lights come back.
	const m = blackout ? 0 : master;
	for (const f of fixtures) {
		const vals = fixtureValues(f.kind, levels[f.id], m);
		vals.forEach((v, k) => {
			const ch = f.address - 1 + k;
			// Two lights on one channel: the brighter wins (patch warns).
			if (ch < UNIVERSE) frame[ch] = Math.max(frame[ch], v);
		});
	}
	return frame;
}

/** Part-way between two frames (t 0 → a, 1 → b). */
export function mixFrames(a: Uint8Array, b: Uint8Array, t: number): Uint8Array {
	const k = Math.max(0, Math.min(1, t));
	const out = new Uint8Array(UNIVERSE);
	for (let i = 0; i < UNIVERSE; i++) {
		out[i] = Math.round(a[i] + (b[i] - a[i]) * k);
	}
	return out;
}

/** Levels part-way between two looks, for the on-screen preview. */
export function mixLevels(
	fixtures: Fixture[],
	a: Record<string, Level>,
	b: Record<string, Level>,
	t: number,
): Record<string, Level> {
	const k = Math.max(0, Math.min(1, t));
	const out: Record<string, Level> = {};
	for (const f of fixtures) {
		const from = a[f.id] ?? { i: 0, c: b[f.id]?.c ?? "#ffffff" };
		const to = b[f.id] ?? { i: 0, c: from.c };
		const [r1, g1, b1] = hexToRgb(from.c);
		const [r2, g2, b2] = hexToRgb(to.c);
		const mix = (x: number, y: number) => Math.round(x + (y - x) * k);
		const hex = [mix(r1, r2), mix(g1, g2), mix(b1, b2)]
			.map((v) => v.toString(16).padStart(2, "0"))
			.join("");
		const lv: Level = { i: mix(from.i, to.i), c: `#${hex}` };
		// The move switches over at the start; aims glide.
		const fx = k > 0 ? to.fx : from.fx;
		if (fx) {
			lv.fx = fx;
			lv.sp = (k > 0 ? to.sp : from.sp) ?? 50;
		}
		if (from.ax != null || to.ax != null) {
			lv.ax = mix(from.ax ?? 50, to.ax ?? from.ax ?? 50);
			lv.ay = mix(from.ay ?? 50, to.ay ?? from.ay ?? 50);
		}
		out[f.id] = lv;
	}
	return out;
}

/** Enttec DMX USB Pro: "send DMX" message (label 6), start code 0. */
export function proPacket(frame: Uint8Array): Uint8Array {
	const len = UNIVERSE + 1;
	const out = new Uint8Array(len + 5);
	out[0] = 0x7e;
	out[1] = 6;
	out[2] = len & 0xff;
	out[3] = len >> 8;
	out[4] = 0; // start code
	out.set(frame, 5);
	out[out.length - 1] = 0xe7;
	return out;
}

/** Open DMX style cable: start code then the channels, sent after a break. */
export function openPacket(frame: Uint8Array): Uint8Array {
	const out = new Uint8Array(UNIVERSE + 1);
	out.set(frame, 1);
	return out;
}

export const DRIVERS = ["pro", "open"] as const;
export type Driver = (typeof DRIVERS)[number];
export const DRIVER_LABEL: Record<Driver, string> = {
	pro: "Enttec DMX USB Pro (or Pro-compatible)",
	open: "Open DMX style cable (FTDI)",
};
/** Serial settings each box needs. */
export const DRIVER_SERIAL: Record<
	Driver,
	{ baudRate: number; stopBits: 1 | 2 }
> = {
	pro: { baudRate: 57600, stopBits: 1 },
	open: { baudRate: 250000, stopBits: 2 },
};

/** Quick colours offered on every colour light. */
export const SWATCHES = [
	{ name: "Warm white", c: "#ffd6a0" },
	{ name: "White", c: "#ffffff" },
	{ name: "Teal", c: "#0197b2" },
	{ name: "Blue", c: "#1f4bff" },
	{ name: "Purple", c: "#8a2be2" },
	{ name: "Red", c: "#ff1a1a" },
	{ name: "Coral", c: "#f26b4f" },
	{ name: "Amber", c: "#f5b841" },
] as const;

/** Lights in console order: by group (named groups first), then address. */
export function groupFixtures(
	fixtures: Fixture[],
): { group: string; fixtures: Fixture[] }[] {
	const map = new Map<string, Fixture[]>();
	for (const f of [...fixtures].sort((a, b) => a.address - b.address)) {
		const g = f.group.trim();
		map.set(g, [...(map.get(g) ?? []), f]);
	}
	return [...map.entries()]
		.sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
		.map(([group, list]) => ({ group, fixtures: list }));
}

/** Short new id for a light or a look. */
export function newId(prefix: string): string {
	return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

// ---- HC Lights (docs/07 § 163) -------------------------------------------

/**
 * Aim picture → pan and tilt bytes. Until a light has been "taught the room"
 * this is a straight line over the middle half of pan and most of tilt, so a
 * drag never whips a light right round.
 */
export function aimToPanTilt(ax: number, ay: number): [number, number] {
	const clamp = (v: number) => Math.max(0, Math.min(100, v));
	const pan = Math.round(64 + clamp(ax) * 1.28);
	const tilt = Math.round(20 + clamp(ay) * 2.1);
	return [pan, tilt];
}

/**
 * Where a moving light points: its saved aim, or — before it has one —
 * straight out from where it hangs, a little above the middle of the back
 * wall, so dots never start on top of each other.
 */
export function aimOf(
	f: Fixture,
	lv: Level | undefined,
): { ax: number; ay: number } {
	if (lv?.ax != null && lv.ay != null) return { ax: lv.ax, ay: lv.ay };
	const across = f.x != null ? (f.x / ROOM_W) * 100 : 50;
	return { ax: Math.round(25 + across * 0.5), ay: 35 };
}

/**
 * How bright (0–1) a light's move makes it at this moment. `index`/`count`
 * place the light in its group so a chase runs along them.
 */
export function effectFactor(
	fx: Effect | undefined,
	speed: number | undefined,
	ms: number,
	index = 0,
	count = 1,
): number {
	if (!fx || fx === "solid") return 1;
	const sp = Math.max(0, Math.min(100, speed ?? 50)) / 100;
	if (fx === "fade") {
		// Slow breathing between 15% and full: 8 s … 1.5 s a cycle.
		const period = 8000 - sp * 6500;
		const ph = ((ms + index * 300) % period) / period;
		return 0.15 + 0.85 * (0.5 - 0.5 * Math.cos(ph * 2 * Math.PI));
	}
	if (fx === "pulse") {
		// Quick swell then drop: 1.6 s … 0.3 s a beat.
		const period = 1600 - sp * 1300;
		const ph = (ms % period) / period;
		return Math.max(0.05, 1 - ph);
	}
	if (fx === "strobe") {
		// 2 … 12 flashes a second, short on-time.
		const hz = 2 + sp * 10;
		const ph = ((ms / 1000) * hz) % 1;
		return ph < 0.3 ? 1 : 0;
	}
	// chase: one light at a time along the group.
	const n = Math.max(1, count);
	const step = 700 - sp * 600;
	const lit = Math.floor(ms / step) % n;
	return lit === index ? 1 : 0.08;
}

/** Levels with every move worked out for this moment (for DMX + the picture). */
export function liveLevels(
	fixtures: Fixture[],
	levels: Record<string, Level>,
	ms: number,
): Record<string, Level> {
	const byGroup = new Map<string, Fixture[]>();
	for (const f of fixtures) {
		byGroup.set(f.group, [...(byGroup.get(f.group) ?? []), f]);
	}
	const out: Record<string, Level> = {};
	for (const f of fixtures) {
		const lv = levels[f.id];
		if (!lv) continue;
		if (!lv.fx || lv.fx === "solid" || f.kind === "haze") {
			out[f.id] = lv;
			continue;
		}
		const group = (byGroup.get(f.group) ?? [f]).filter(
			(g) => levels[g.id]?.fx === lv.fx,
		);
		const idx = Math.max(
			0,
			group.findIndex((g) => g.id === f.id),
		);
		const k = effectFactor(lv.fx, lv.sp, ms, idx, group.length);
		out[f.id] = { ...lv, i: lv.i * k };
	}
	return out;
}

/** True when any light is doing a move (the page then ticks ~30 times a second). */
export function anyMoving(levels: Record<string, Level>): boolean {
	return Object.values(levels).some((l) => l.fx && l.fx !== "solid" && l.i > 0);
}

export const AIM_MODES = ["together", "fan", "mirror"] as const;
export type AimMode = (typeof AIM_MODES)[number];
export const AIM_MODE_LABEL: Record<AimMode, string> = {
	together: "Together",
	fan: "Fan out",
	mirror: "Mirror",
};

type Aim = { ax: number; ay: number };
const clampAim = (a: Aim): Aim => ({
	ax: Math.round(Math.max(0, Math.min(100, a.ax))),
	ay: Math.round(Math.max(0, Math.min(100, a.ay))),
});

/**
 * Where every chosen moving light points after one is dragged to `to`.
 *   together — they all shift by the same amount, keeping their spacing.
 *   fan      — they line up evenly across, centred on the finger.
 *   mirror   — lights on the same side follow; the other side mirrors.
 * `movers` should be in left-to-right order on the stage.
 */
export function moveAims(
	mode: AimMode,
	movers: Fixture[],
	aims: Record<string, Aim>,
	draggedId: string,
	to: Aim,
): Record<string, Aim> {
	const out: Record<string, Aim> = {};
	const from = aims[draggedId] ?? { ax: 50, ay: 50 };
	if (mode === "together") {
		const dx = to.ax - from.ax;
		const dy = to.ay - from.ay;
		for (const f of movers) {
			const a = aims[f.id] ?? { ax: 50, ay: 50 };
			out[f.id] = clampAim({ ax: a.ax + dx, ay: a.ay + dy });
		}
		return out;
	}
	if (mode === "fan") {
		const n = movers.length;
		const gap = n > 1 ? Math.min(18, 70 / (n - 1)) : 0;
		const start = to.ax - (gap * (n - 1)) / 2;
		movers.forEach((f, i) => {
			out[f.id] = clampAim({ ax: start + gap * i, ay: to.ay });
		});
		return out;
	}
	const centre = ROOM_W / 2;
	const dragged = movers.find((f) => f.id === draggedId);
	const left = (dragged?.x ?? centre) < centre;
	for (const f of movers) {
		const same = (f.x ?? centre) < centre === left;
		out[f.id] = clampAim(same ? to : { ax: 100 - to.ax, ay: to.ay });
	}
	return out;
}

/**
 * Heart City's room as first set up (names and places from the old lighting
 * program). Kinds and addresses are guesses until they are checked against
 * the real lights; Set up lights changes any of them.
 */
type Starter = Pick<Fixture, "name" | "kind" | "group" | "x" | "y">;
export function heartCityRoom(): Starter[] {
	const out: Starter[] = [];
	const add = (
		names: string[],
		kind: FixtureKind,
		group: string,
		at: (i: number) => [number, number],
	) =>
		names.forEach((name, i) => {
			const [x, y] = at(i);
			out.push({ name, kind, group, x, y });
		});
	add(["MH1", "MH2", "MH3", "MH4"], "mover", "Top movers", (i) => [
		330 + i * 80,
		58,
	]);
	add(["MB5", "MB2"], "mover", "Side movers", (i) => [150, 150 + i * 100]);
	add(["MB3", "MB4"], "mover", "Side movers", (i) => [750, 150 + i * 100]);
	add(["LBP16", "P3", "LBP14", "LBP13"], "rgbw", "Side trusses", (i) => [
		58 + i * 8,
		130 + i * 70,
	]);
	add(["LBP1", "LBP2", "LBP4", "LBP3"], "rgbw", "Side trusses", (i) => [
		842 - i * 8,
		130 + i * 70,
	]);
	add(["SB1", "SB2", "SB3"], "rgb", "Strip bars", (i) => [226, 148 + i * 72]);
	add(["SB4", "SB5", "SB6"], "rgb", "Strip bars", (i) => [674, 148 + i * 72]);
	add(
		["LBP12", "LBP11", "LBP10", "LBP7", "LBP6", "LBP5"],
		"rgbw",
		"Front truss",
		(i) => [230 + i * 88, 420],
	);
	add(["MB7", "MB1", "MB8", "MB6"], "mover", "Floor movers", (i) => [
		240 + i * 124,
		505,
	]);
	add(["LBP19", "LBP18", "LBP15"], "rgbw", "Floor pars", (i) => [
		302 + i * 124,
		505,
	]);
	add(["F1"], "haze", "Haze", () => [686, 505]);
	add(["L1"], "rgb", "Drums", () => [769, 537]);
	add(["B3", "B5", "B1", "B4"], "dimmer", "House", (i) => [190 + i * 173, 656]);
	return out;
}

/** The starter room as real lights, numbered one after another from channel 1. */
export function starterFixtures(): Fixture[] {
	const list: Fixture[] = [];
	for (const s of heartCityRoom()) {
		list.push({ ...s, id: newId("fx"), address: nextAddress(list, s.kind) });
	}
	return list;
}
