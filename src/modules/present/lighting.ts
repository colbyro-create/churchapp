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
] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];

export const KIND_LABEL: Record<FixtureKind, string> = {
	dimmer: "Dimmer (1 channel)",
	rgb: "Colour light — Red, Green, Blue (3 channels)",
	rgbw: "Colour light — Red, Green, Blue, White (4 channels)",
	drgb: "Colour light — Dimmer, Red, Green, Blue (4 channels)",
	drgbw: "Colour light — Dimmer, Red, Green, Blue, White (5 channels)",
};

const CHANNELS: Record<FixtureKind, number> = {
	dimmer: 1,
	rgb: 3,
	rgbw: 4,
	drgb: 4,
	drgbw: 5,
};

export function channelCount(kind: FixtureKind): number {
	return CHANNELS[kind];
}

export function hasColour(kind: FixtureKind): boolean {
	return kind !== "dimmer";
}

export type Fixture = {
	id: string;
	name: string;
	/** First DMX channel, 1–512 (the number set on the light itself). */
	address: number;
	kind: FixtureKind;
	/** Optional heading on the console, e.g. "Stage" or "House". */
	group: string;
};

/** One light's setting: brightness 0–100 and a colour (ignored by dimmers). */
export type Level = { i: number; c: string };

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

export type LightingSettings = { fixtures: Fixture[]; looks: Look[] };

export const MAX_FIXTURES = 96;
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
});

export const levelSchema = z.object({
	i: z.coerce.number().min(0).max(100),
	c: z.string().regex(HEX).default("#ffffff"),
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
	return { fixtures, looks };
}

/** Keep only levels for lights that still exist; round the numbers. */
export function cleanLook(look: Look, fixtureIds: Set<string>): Look {
	const levels: Record<string, Level> = {};
	for (const [id, lv] of Object.entries(look.levels)) {
		if (!fixtureIds.has(id)) continue;
		levels[id] = { i: round(lv.i), c: lv.c.toLowerCase() };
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
	const [r, g, b] = hexToRgb(level?.c ?? "#ffffff");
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
	if (blackout) return frame;
	for (const f of fixtures) {
		const vals = fixtureValues(f.kind, levels[f.id], master);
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
		out[f.id] = { i: mix(from.i, to.i), c: `#${hex}` };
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
