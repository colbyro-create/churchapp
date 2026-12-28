// Sticker check-in rules (docs/07 § 138). Pure — no DB.
//
// Each pre-printed sticker carries a 4-digit number (1000–9999) and a QR
// code for `<site>/k/<number>`. A parent sticks one on their child and scans
// it; that number is the child's pick-up code for that service. Numbers
// repeat from roll to roll — a number only has to be unique among the
// children still checked in to the same service.

import { membersOrigin } from "@/modules/invites/rules";

export type CheckinStyle = "printer" | "stickers";

export const CHECKIN_STYLES: readonly CheckinStyle[] = ["printer", "stickers"];

export function asCheckinStyle(v: unknown): CheckinStyle {
	return v === "stickers" ? "stickers" : "printer";
}

export const STICKER_MIN = 1000;
export const STICKER_MAX = 9999;

/** A sticker number from a scan or typed in, or null. */
export function cleanSticker(raw: unknown): string | null {
	if (typeof raw !== "string" && typeof raw !== "number") return null;
	const s = String(raw).replace(/\D/g, "");
	if (s.length !== 4) return null;
	const n = Number(s);
	return n >= STICKER_MIN && n <= STICKER_MAX ? s : null;
}

/** The address a sticker's QR code opens (the members app's address). */
export function stickerUrl(origin: string, code: string): string {
	return `${membersOrigin(origin)}/k/${code}`;
}

/** One line per sticker for a label company: number, then QR address. */
export function stickerCsv(origin: string, codes: readonly string[]): string {
	const rows = [
		"number,qr_link",
		...codes.map((c) => `${c},${stickerUrl(origin, c)}`),
	];
	return `${rows.join("\r\n")}\r\n`;
}

/** Parents can scan from 90 minutes before a service until 90 minutes in. */
export const STICKER_OPENS_MINUTES = 90;
export const STICKER_CLOSES_MINUTES = 90;

export function stickerOpen(startsAt: Date, now: Date = new Date()): boolean {
	const t = startsAt.getTime();
	const n = now.getTime();
	return (
		n >= t - STICKER_OPENS_MINUTES * 60_000 &&
		n <= t + STICKER_CLOSES_MINUTES * 60_000
	);
}

/** Sticker numbers for a run, e.g. a test sheet or a vendor order. */
export function stickerRange(from: number, count: number): string[] {
	const start = Math.max(STICKER_MIN, Math.min(STICKER_MAX, Math.floor(from)));
	const n = Math.max(0, Math.min(STICKER_MAX - start + 1, Math.floor(count)));
	return Array.from({ length: n }, (_, i) => String(start + i));
}
