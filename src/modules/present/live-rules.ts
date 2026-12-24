// Heart City Present live link (docs/07 § 127): the Present computer posts
// what's on screen; the pastor's iPad and phone remotes read it and send
// Next / Back / go-to back. Different devices can't use BroadcastChannel,
// so this goes through the server (about once a second). Pure.

import { z } from "zod";

export const MODES = ["live", "clear", "logo", "black"] as const;

export const commandSchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("next") }),
	z.object({ kind: z.literal("back") }),
	z.object({
		kind: z.literal("goto"),
		cueId: z.string().min(1).max(64),
		slide: z.number().int().min(-1).max(500),
	}),
	z.object({ kind: z.literal("mode"), mode: z.enum(MODES) }),
	z.object({
		kind: z.literal("timer"),
		action: z.enum(["start", "pause", "resume", "reset"]),
		minutes: z.number().min(1).max(180).optional(),
	}),
]);
export type RemoteCommand = z.infer<typeof commandSchema>;

/** Biggest live state we store (a frame with signed links is a few KB). */
export const MAX_STATE_BYTES = 200_000;
/** Commands older than this are thrown away. */
export const COMMAND_TTL_MS = 10 * 60 * 1000;
/** A remote that hasn't checked in for this long counts as gone. */
export const REMOTE_GONE_MS = 15_000;
/** The Present computer counts as gone after this long without posting. */
export const OPERATOR_GONE_MS = 20_000;

export function isRecent(at: Date | string | null, now: number, ms: number) {
	if (!at) return false;
	const t = typeof at === "string" ? Date.parse(at) : at.getTime();
	return now - t <= ms;
}

/** Plain words for a command (the operator shows the last one). */
export function commandText(c: RemoteCommand): string {
	switch (c.kind) {
		case "next":
			return "Next";
		case "back":
			return "Back";
		case "goto":
			return "Jump";
		case "mode":
			return c.mode === "live" ? "Words back on" : `Show ${c.mode}`;
		case "timer":
			return `Timer ${c.action}`;
	}
}

export type AnnotationStroke = {
	/** Which step of the notes (cue id + slide). */
	at: string;
	tool: "pen" | "highlight";
	color: string;
	/** Points as [x, y] in fractions of the notes box width. */
	pts: [number, number][];
};
export type Annotations = { strokes: AnnotationStroke[] };

export const MAX_ANNOTATION_BYTES = 400_000;
const COLORS = new Set(["#0B2E36", "#F26B4F", "#0197B2", "#F5B841", "#E11D48"]);

/** Untrusted JSON → clean strokes (bad ones dropped, points rounded). */
export function normalizeAnnotations(raw: unknown): Annotations {
	const list =
		raw &&
		typeof raw === "object" &&
		Array.isArray((raw as Annotations).strokes)
			? (raw as { strokes: unknown[] }).strokes
			: [];
	const strokes: AnnotationStroke[] = [];
	for (const s of list.slice(0, 2000)) {
		if (!s || typeof s !== "object") continue;
		const o = s as Record<string, unknown>;
		if (typeof o.at !== "string" || o.at.length > 80) continue;
		const tool = o.tool === "highlight" ? "highlight" : "pen";
		const color =
			typeof o.color === "string" && COLORS.has(o.color) ? o.color : "#0B2E36";
		if (!Array.isArray(o.pts)) continue;
		const pts: [number, number][] = [];
		for (const p of o.pts.slice(0, 1500)) {
			if (!Array.isArray(p) || p.length < 2) continue;
			const x = Number(p[0]);
			const y = Number(p[1]);
			if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
			if (x < -0.1 || x > 1.1 || y < -0.1 || y > 50) continue;
			pts.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
		}
		if (pts.length) strokes.push({ at: o.at, tool, color, pts });
	}
	return { strokes };
}
