// Week / day view layout: timed events placed by minutes, side by side
// when they overlap (like Google Calendar). Pure; unit-tested.

import { formatInCampusTz } from "@/lib/date/campus-tz";
import { dayOf, daysCovered, type Span, type Ymd } from "./grid";

export type Placed<E> = {
	event: E;
	day: number; // column
	startMin: number;
	endMin: number;
	lane: number;
	lanes: number;
};

const MIN_LENGTH = 30;

function minutes(d: Date, tz: string) {
	const t = formatInCampusTz(d, tz, "inputDatetimeLocal").slice(11);
	return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
}

/** Goes in the top "all day" row instead of the hours grid. */
export function isAllDayRow(e: Span, tz: string): boolean {
	return e.allDay || daysCovered(e, tz).length > 1;
}

export function layoutTimed<E extends Span>(
	events: E[],
	days: Ymd[],
	tz: string,
): Placed<E>[] {
	const placed: Placed<E>[] = [];
	days.forEach((day, col) => {
		const todays = events
			.filter((e) => !isAllDayRow(e, tz) && dayOf(e.startsAt, tz) === day)
			.map((e) => {
				const startMin = minutes(e.startsAt, tz);
				let endMin = e.endsAt ? minutes(e.endsAt, tz) : startMin + 60;
				if (e.endsAt && dayOf(e.endsAt, tz) !== day) endMin = 24 * 60; // ends at midnight
				endMin = Math.min(24 * 60, Math.max(endMin, startMin + MIN_LENGTH));
				return { event: e, day: col, startMin, endMin, lane: 0, lanes: 1 };
			})
			.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
		// Group events that overlap (directly or through a chain), then give
		// each the first free lane inside its group.
		let group: typeof todays = [];
		let groupEnd = -1;
		const flush = () => {
			const laneEnds: number[] = [];
			for (const p of group) {
				let lane = laneEnds.findIndex((end) => end <= p.startMin);
				if (lane < 0) lane = laneEnds.length;
				laneEnds[lane] = p.endMin;
				p.lane = lane;
			}
			for (const p of group) p.lanes = laneEnds.length;
			placed.push(...group);
			group = [];
		};
		for (const p of todays) {
			if (group.length && p.startMin >= groupEnd) flush();
			group.push(p);
			groupEnd = Math.max(groupEnd, p.endMin);
		}
		if (group.length) flush();
	});
	return placed;
}

/** Sunday-first week containing `day`. */
export function weekOf(day: Ymd): Ymd[] {
	const [y, m, d] = day.split("-").map(Number);
	const start = new Date(Date.UTC(y, m - 1, d));
	start.setUTCDate(start.getUTCDate() - start.getUTCDay());
	return Array.from({ length: 7 }, (_, i) => {
		const x = new Date(start);
		x.setUTCDate(start.getUTCDate() + i);
		return x.toISOString().slice(0, 10);
	});
}

/** Snap a minute offset to 15 minutes, within the day. */
export function snap(min: number, step = 15): number {
	return Math.max(0, Math.min(24 * 60 - step, Math.round(min / step) * step));
}

export function hhmm(min: number): string {
	return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** "Jan 3 – 9, 2027" / "Dec 27, 2026 – Jan 2, 2027". */
export function weekTitle(days: Ymd[]): string {
	const f = (d: Ymd, o: Intl.DateTimeFormatOptions) =>
		new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
			timeZone: "UTC",
			...o,
		});
	const a = days[0];
	const b = days[days.length - 1];
	if (a.slice(0, 4) !== b.slice(0, 4)) {
		return `${f(a, { month: "short", day: "numeric", year: "numeric" })} – ${f(b, { month: "short", day: "numeric", year: "numeric" })}`;
	}
	if (a.slice(5, 7) !== b.slice(5, 7)) {
		return `${f(a, { month: "short", day: "numeric" })} – ${f(b, { month: "short", day: "numeric" })}, ${a.slice(0, 4)}`;
	}
	return `${f(a, { month: "short", day: "numeric" })} – ${Number(b.slice(8))}, ${a.slice(0, 4)}`;
}
