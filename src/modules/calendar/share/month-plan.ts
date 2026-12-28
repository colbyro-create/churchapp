// What goes in each day box of the Facebook calendar graphic (docs/07
// § 136). Every event is shown: all-day / multi-day events as bars across
// the week, timed events as small chips in their day. When a day can't fit
// them all the last line says "+N more". Pure; unit-tested.

import { formatInCampusTz } from "@/lib/date/campus-tz";
import { monthGrid, type Ymd } from "../grid";
import { layoutWeek } from "../layout";
import type { ShareEvent } from "./summary";

export type PlanDims = {
	colW: number;
	rowH: number;
	/** Space taken by the day number at the top of a box. */
	numH: number;
	barH: number;
	gap: number;
	chipFont: number;
	chipLineH: number;
	/** Height of the small time line above the name. */
	timeH: number;
	/** Inside padding of a chip (each side). */
	chipPad: number;
	moreH: number;
	maxBarLanes: number;
};

export type Chip = {
	name: string;
	time: string;
	color: string;
	lines: number;
	height: number;
};
export type Bar = {
	name: string;
	color: string;
	col: number;
	span: number;
	lane: number;
	fromBefore: boolean;
	intoAfter: boolean;
};
export type DayPlan = {
	ymd: Ymd;
	inMonth: boolean;
	chips: Chip[];
	more: number;
};
export type WeekPlan = { days: DayPlan[]; bars: Bar[]; barLanes: number };

/** "10:00 AM" → "10am", "6:30 PM" → "6:30pm". */
export function compactTime(d: Date, tz: string) {
	return formatInCampusTz(d, tz, "time")
		.replace(/:00(?=\s)/, "")
		.replace(/\s?(AM|PM)$/i, (_, ap: string) => ap.toLowerCase());
}

/** Rough width of bold Inter text in ems (narrow / wide letters differ). */
export function textEm(s: string) {
	let w = 0;
	for (const ch of s) {
		if (ch === " ") w += 0.27;
		else if ("ijlI.,'’:;!|".includes(ch)) w += 0.27;
		else if ("ftr()-".includes(ch)) w += 0.38;
		else if ("mwMW".includes(ch)) w += 0.86;
		else if (ch >= "A" && ch <= "Z") w += 0.68;
		else if (ch >= "0" && ch <= "9") w += 0.6;
		else w += 0.57;
	}
	return w;
}

/** Inside width of a chip (cell padding 4 + 4, colour edge 5, chip padding). */
function innerWidth(dims: PlanDims) {
	return dims.colW - 8 - 5 - (dims.chipPad + 2) * 2 - 2;
}

/** Word-wrapped line count for an event name in a chip. */
export function chipLines(name: string, dims: PlanDims, cap = 2) {
	const max = innerWidth(dims) / dims.chipFont;
	let lines = 1;
	let used = 0;
	for (const w of name.split(/\s+/).filter(Boolean)) {
		const len = textEm(w);
		if (used === 0) used = len;
		else if (used + 0.27 + len <= max) used += 0.27 + len;
		else {
			lines++;
			used = len;
		}
		// A single word wider than the chip breaks onto more lines.
		while (used > max) {
			lines++;
			used -= max;
		}
	}
	return Math.min(cap, lines);
}

/** Longest name that still fits in two lines, with "…" when cut. */
export function clampName(name: string, dims: PlanDims) {
	if (chipLines(name, dims, 3) <= 2) return name;
	let cut = name;
	while (cut.length > 1 && chipLines(`${cut}…`, dims, 3) > 2)
		cut = cut.slice(0, -1).trimEnd();
	return `${cut}…`;
}

export function planShareMonth(
	year: number,
	month: number,
	events: ShareEvent[],
	tz: string,
	dims: PlanDims,
): WeekPlan[] {
	const weeks = monthGrid(year, month);
	const inMonth = (d: Ymd) => Number(d.slice(5, 7)) === month;
	return weeks.map((week) => {
		const { segments } = layoutWeek(week, events, tz);
		const filled = segments.filter((s) => s.filled);
		const lanesUsed = filled.reduce((m, s) => Math.max(m, s.lane + 1), 0);
		const barLanes = Math.min(lanesUsed, dims.maxBarLanes);
		const bars: Bar[] = filled
			.filter((s) => s.lane < barLanes)
			.map((s) => ({
				name: s.event.name,
				color: s.event.color,
				col: s.col,
				span: s.span,
				lane: s.lane,
				fromBefore: s.fromBefore,
				intoAfter: s.intoAfter,
			}));
		const hiddenBars = Array(7).fill(0);
		for (const s of filled) {
			if (s.lane < barLanes) continue;
			for (let c = s.col; c < s.col + s.span; c++) hiddenBars[c]++;
		}
		const room =
			dims.rowH - dims.numH - barLanes * (dims.barH + dims.gap) - dims.gap;
		const days: DayPlan[] = week.map((ymd, col) => {
			const timed = segments
				.filter((s) => !s.filled && s.col === col)
				.map((s) => s.event)
				.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
			const chips: Chip[] = [];
			let used = 0;
			let shown = 0;
			for (const [i, e] of timed.entries()) {
				const time = compactTime(e.startsAt, tz);
				const name = clampName(e.name, dims);
				const lines = chipLines(name, dims);
				const height = dims.timeH + lines * dims.chipLineH + dims.chipPad * 2;
				const left = timed.length - i - 1 + hiddenBars[col];
				const need = height + dims.gap + (left > 0 ? dims.moreH : 0);
				if (used + need > room) break;
				chips.push({ name, time, color: e.color, lines, height });
				used += height + dims.gap;
				shown++;
			}
			return {
				ymd,
				inMonth: inMonth(ymd),
				chips: inMonth(ymd) ? chips : [],
				more: inMonth(ymd) ? timed.length - shown + hiddenBars[col] : 0,
			};
		});
		return { days, bars, barLanes };
	});
}

/** A soft tint of an event colour for chip backgrounds (hex in, hex out). */
export function tint(hex: string, amount = 0.2, base = "#FFFFFF") {
	const p = (h: string) => {
		const s = h.replace("#", "");
		const f =
			s.length === 3
				? s
						.split("")
						.map((c) => c + c)
						.join("")
				: s.padEnd(6, "0").slice(0, 6);
		return [0, 2, 4].map((i) => Number.parseInt(f.slice(i, i + 2), 16) || 0);
	};
	const a = p(hex);
	const b = p(base);
	return `#${a
		.map((v, i) =>
			Math.round(b[i] + (v - b[i]) * amount)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
}
