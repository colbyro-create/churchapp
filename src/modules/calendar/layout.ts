// Google-Calendar-style week rows: every event becomes a bar across the
// days it covers, stacked into the first free lane. Pure; unit-tested.

import { daysCovered, type Span, type Ymd } from "./grid";

export type Segment<E> = {
	event: E;
	/** 0–6 column of the first visible day. */
	col: number;
	span: number;
	lane: number;
	/** Bar continues from the previous week / into the next. */
	fromBefore: boolean;
	intoAfter: boolean;
	/** Drawn as a filled bar (all-day or multi-day) vs a dot + time chip. */
	filled: boolean;
};

export function layoutWeek<E extends Span>(
	week: Ymd[],
	events: E[],
	tz: string,
): { segments: Segment<E>[]; lanes: number } {
	const first = week[0];
	const last = week[week.length - 1];
	const placed: { e: E; days: Ymd[] }[] = [];
	for (const e of events) {
		const days = daysCovered(e, tz);
		if (days[days.length - 1] < first || days[0] > last) continue;
		placed.push({ e, days });
	}
	// Longer bars first, then earlier, so they claim the top lanes.
	placed.sort(
		(a, b) =>
			Number(b.days.length > 1 || b.e.allDay) -
				Number(a.days.length > 1 || a.e.allDay) ||
			b.days.length - a.days.length ||
			a.e.startsAt.getTime() - b.e.startsAt.getTime(),
	);
	const taken: boolean[][] = []; // lane → one flag per column
	const segments: Segment<E>[] = [];
	for (const { e, days } of placed) {
		const startDay = days[0] < first ? first : days[0];
		const endDay = days[days.length - 1] > last ? last : days[days.length - 1];
		const col = week.indexOf(startDay);
		const end = week.indexOf(endDay);
		let lane = 0;
		while (taken[lane]?.slice(col, end + 1).some(Boolean)) lane++;
		taken[lane] ??= Array(week.length).fill(false);
		for (let c = col; c <= end; c++) taken[lane][c] = true;
		segments.push({
			event: e,
			col,
			span: end - col + 1,
			lane,
			fromBefore: days[0] < first,
			intoAfter: days[days.length - 1] > last,
			filled: e.allDay || days.length > 1,
		});
	}
	return { segments, lanes: taken.length };
}

/** How many segments in each column are hidden past `maxLanes`. */
export function hiddenPerDay<E>(
	segments: Segment<E>[],
	maxLanes: number,
	columns = 7,
): number[] {
	const out = Array(columns).fill(0);
	for (const s of segments) {
		if (s.lane < maxLanes) continue;
		for (let c = s.col; c < s.col + s.span; c++) out[c]++;
	}
	return out;
}
