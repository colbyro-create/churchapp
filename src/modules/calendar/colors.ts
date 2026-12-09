// Calendar colors: brand palette first (CLAUDE.md), then a few friendly
// extras. Event text never takes the calendar color; on a filled bar it
// uses whichever ink (deep or white) reads better.

export const CALENDAR_SWATCHES: { name: string; hex: string }[] = [
	{ name: "Teal", hex: "#0197B2" },
	{ name: "Sunshine", hex: "#F5B841" },
	{ name: "Coral", hex: "#F26B4F" },
	{ name: "Deep Water", hex: "#0B2E36" },
	{ name: "Black", hex: "#111111" },
	{ name: "Lagoon", hex: "#016E82" },
	{ name: "Sage", hex: "#6E9F6B" },
	{ name: "Plum", hex: "#8A5A9E" },
];

export const DEEP = "#0B2E36";
export const WHITE = "#FFFFFF";

function channel(c: number) {
	const s = c / 255;
	return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
	const n = Number.parseInt(hex.slice(1), 16);
	return (
		0.2126 * channel((n >> 16) & 255) +
		0.7152 * channel((n >> 8) & 255) +
		0.0722 * channel(n & 255)
	);
}

export function contrast(a: string, b: string): number {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
}

/** Text color for a filled bar of `hex`. */
export function inkOn(hex: string): string {
	return contrast(hex, DEEP) >= contrast(hex, WHITE) ? DEEP : WHITE;
}

export function swatchName(hex: string): string {
	return (
		CALENDAR_SWATCHES.find((s) => s.hex === hex.toUpperCase())?.name ?? hex
	);
}

/** Pending events: diagonal light stripes over the calendar color. */
export const PENDING_STRIPES =
	"repeating-linear-gradient(135deg, rgb(255 255 255 / 0.55) 0 5px, transparent 5px 11px)";
