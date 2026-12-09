// Calendar date math. Pure; unit-tested. Days are "YYYY-MM-DD" strings in
// the church's time zone; instants are UTC Dates. Conversion goes through
// src/lib/date/campus-tz (the one place we do time zones).

import { formatInCampusTz, fromCampusLocal } from "@/lib/date/campus-tz";

export type Ymd = string; // "2026-12-09"

const pad = (n: number) => String(n).padStart(2, "0");

export function ymd(y: number, m: number, d: number): Ymd {
	const dt = new Date(Date.UTC(y, m - 1, d));
	return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDays(day: Ymd, n: number): Ymd {
	const [y, m, d] = day.split("-").map(Number);
	return ymd(y, m, d + n);
}

/** 0 = Sunday. */
export function weekday(day: Ymd): number {
	const [y, m, d] = day.split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "2026-12" → {year, month}; anything else → null. */
export function parseMonth(
	v: string | undefined,
): { year: number; month: number } | null {
	const m = /^(\d{4})-(\d{2})$/.exec(v ?? "");
	if (!m) return null;
	const year = +m[1];
	const month = +m[2];
	return year >= 2000 && year <= 2100 && month >= 1 && month <= 12
		? { year, month }
		: null;
}

export function isYmd(v: string | undefined): v is Ymd {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? "");
	return m !== null && ymd(+m[1], +m[2], +m[3]) === v;
}

export function monthKey(year: number, month: number): string {
	return `${year}-${pad(month)}`;
}

export function shiftMonth(year: number, month: number, by: number) {
	const d = new Date(Date.UTC(year, month - 1 + by, 1));
	return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/** Weeks (Sunday first) covering the month, 7 days each. */
export function monthGrid(year: number, month: number): Ymd[][] {
	const first = ymd(year, month, 1);
	let day = addDays(first, -weekday(first));
	const weeks: Ymd[][] = [];
	do {
		const week: Ymd[] = [];
		for (let i = 0; i < 7; i++) {
			week.push(day);
			day = addDays(day, 1);
		}
		weeks.push(week);
	} while (day.slice(0, 7) === first.slice(0, 7));
	return weeks;
}

/** Local midnight of `day` as a UTC instant. */
export function startOfDay(day: Ymd, tz: string): Date {
	return fromCampusLocal(`${day}T00:00`, tz);
}

/** The church-local day an instant falls on. */
export function dayOf(instant: Date, tz: string): Ymd {
	return formatInCampusTz(instant, tz, "inputDatetimeLocal").slice(0, 10);
}

export type Span = { startsAt: Date; endsAt: Date | null; allDay: boolean };

/**
 * Local days an event covers. Timed events with no end cover their start
 * day. An end exactly at midnight doesn't spill into that next day.
 */
export function daysCovered(e: Span, tz: string): Ymd[] {
	const first = dayOf(e.startsAt, tz);
	if (!e.endsAt || e.endsAt <= e.startsAt) return [first];
	// Step back 1ms so an end at midnight belongs to the previous day.
	const last = dayOf(new Date(e.endsAt.getTime() - 1), tz);
	const out: Ymd[] = [first];
	let d = first;
	while (d < last && out.length < 62) {
		d = addDays(d, 1);
		out.push(d);
	}
	return out;
}

/** "December 2026". */
export function monthTitle(year: number, month: number): string {
	return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
}

/** "Wednesday, December 9". */
export function dayTitle(day: Ymd): string {
	const [y, m, d] = day.split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
		timeZone: "UTC",
	});
}
