// Pure rules for plans, templates and team needs (docs/07 § 59).
// No database here, so it's easy to test.

export type ItemKind =
	| "header"
	| "segment"
	| "song"
	| "media"
	| "scripture"
	| "note"
	| "announcement";

/** The four kinds offered when adding (Planning Center calls a segment an "item"). */
export const ADD_KINDS: { value: ItemKind; label: string }[] = [
	{ value: "segment", label: "Item" },
	{ value: "song", label: "Song" },
	{ value: "header", label: "Header" },
	{ value: "media", label: "Media" },
];

export const KIND_LABEL: Record<ItemKind, string> = {
	header: "Header",
	segment: "Item",
	song: "Song",
	media: "Media",
	scripture: "Scripture",
	note: "Note",
	announcement: "Announcement",
};

/**
 * "5:00" → 300, "5" → 300 (minutes), "1:02:03" → 3723, "" → null.
 * Returns undefined when it can't be read.
 */
export function parseLength(
	raw: string | null | undefined,
): number | null | undefined {
	const v = (raw ?? "").trim();
	if (!v) return null;
	if (/^\d{1,3}$/.test(v)) return Number(v) * 60;
	const m = /^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})$/.exec(v);
	if (!m) return undefined;
	const [, h, min, sec] = m;
	if (Number(sec) > 59) return undefined;
	const total = Number(h ?? 0) * 3600 + Number(min) * 60 + Number(sec);
	return total <= 86400 ? total : undefined;
}

/** 300 → "5:00", 3723 → "1:02:03", null → "". */
export function formatLength(seconds: number | null | undefined): string {
	if (seconds == null) return "";
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = seconds % 60;
	const ss = String(s).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Total length of the order (headers have none). */
export function totalLength(
	items: ReadonlyArray<{ itemType: string; durationSeconds: number | null }>,
): number {
	return items.reduce(
		(sum, i) =>
			i.itemType === "header" ? sum : sum + (i.durationSeconds ?? 0),
		0,
	);
}

/**
 * When each item starts, counting from the service start. Headers start
 * when the next item does.
 */
export function itemStarts(
	items: ReadonlyArray<{ itemType: string; durationSeconds: number | null }>,
	startsAt: Date,
): Date[] {
	let offset = 0;
	return items.map((i) => {
		const at = new Date(startsAt.getTime() + offset * 1000);
		if (i.itemType !== "header") offset += i.durationSeconds ?? 0;
		return at;
	});
}

/** How many a plan needs in a position: its row, or 1 if there's none. */
export function neededFor(
	needs: ReadonlyMap<string, number>,
	positionId: string,
): number {
	return needs.get(positionId) ?? 1;
}

/** Spots still open: needed minus those who haven't declined. */
export function openCount(
	needed: number,
	statuses: ReadonlyArray<"unconfirmed" | "confirmed" | "declined">,
): number {
	const active = statuses.filter((s) => s !== "declined").length;
	return Math.max(0, needed - active);
}

/** "8 needed", "2 of 3", "Full". Shown on team cards. */
export function needLabel(needed: number, active: number): string {
	if (active === 0) return `${needed} needed`;
	if (active >= needed)
		return active > needed ? `${active} of ${needed} (extra)` : "Full";
	return `${active} of ${needed}`;
}

/** "2026-12-13" + "10:00" → "2026-12-13T10:00" (for the datetime field). */
export function localStart(day: string, time: string | null): string {
	const t = time && /^\d{2}:\d{2}$/.test(time) ? time : "10:00";
	return `${day}T${t}`;
}

/** "10:00" + 75 min → "11:15", or null if it would run past midnight. */
export function addMinutes(time: string, minutes: number): string | null {
	const [h, m] = time.split(":").map(Number);
	const total = (h ?? 0) * 60 + (m ?? 0) + minutes;
	if (total >= 24 * 60) return null;
	return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Template items → plan items, numbered 1..n in order. */
export function copyItems<
	T extends {
		orderIndex: number;
		itemType: ItemKind;
		title: string;
		notes: string | null;
		durationSeconds: number | null;
	},
>(items: ReadonlyArray<T>) {
	return [...items]
		.sort((a, b) => a.orderIndex - b.orderIndex)
		.map((i, n) => ({
			orderIndex: n + 1,
			itemType: i.itemType,
			title: i.title,
			notes: i.notes,
			durationSeconds: i.durationSeconds,
		}));
}

/** Most plans added in one go (docs/07 § 81). */
export const MAX_PLANS_AT_ONCE = 52;

/**
 * Dates for adding several plans at once (docs/07 § 81): `count` days
 * starting on `start`, `everyWeeks` apart. "2026-12-27", 3, 1 →
 * ["2026-12-27", "2027-01-03", "2027-01-10"].
 */
export function planDates(
	start: string,
	count: number,
	everyWeeks: number,
): string[] {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return [];
	const n = Math.max(1, Math.min(MAX_PLANS_AT_ONCE, Math.floor(count)));
	const step = Math.max(1, Math.min(4, Math.floor(everyWeeks))) * 7;
	const base = Date.UTC(
		Number(start.slice(0, 4)),
		Number(start.slice(5, 7)) - 1,
		Number(start.slice(8, 10)),
	);
	return Array.from({ length: n }, (_, i) =>
		new Date(base + i * step * 86_400_000).toISOString().slice(0, 10),
	);
}

/** The ids after moving `id` to place `toIndex` (clamped), docs/07 § 113. */
export function moveInOrder(
	ids: string[],
	id: string,
	toIndex: number,
): string[] {
	if (!ids.includes(id)) return ids;
	const rest = ids.filter((x) => x !== id);
	const at = Math.max(0, Math.min(toIndex, rest.length));
	return [...rest.slice(0, at), id, ...rest.slice(at)];
}
