// Leader calendar navigation (docs/07 § 98). Pure; unit-tested.
//  - `cal` URL param: one or more calendar ids joined by commas.
//    Missing (or every calendar ticked) = show everything.
//  - Month / year jump drop-downs.

import { type Ymd, ymd } from "./grid";

export type CalendarView = "month" | "week" | "day" | "list";
export const VIEWS: CalendarView[] = ["month", "week", "day", "list"];

export function calendarHref(p: {
	month?: string;
	date?: string;
	view?: CalendarView;
	cal?: string;
}) {
	const q = new URLSearchParams();
	if (p.month) q.set("month", p.month);
	if (p.date) q.set("date", p.date);
	if (p.view && p.view !== "month") q.set("view", p.view);
	if (p.cal) q.set("cal", p.cal);
	const s = q.toString();
	return s ? `/calendar?${s}` : "/calendar";
}

/** Link to `view`, keeping the day being looked at. */
export function viewHref(view: CalendarView, anchor: Ymd, cal?: string) {
	return view === "week" || view === "day"
		? calendarHref({ view, date: anchor, cal })
		: calendarHref({ view, month: anchor.slice(0, 7), cal });
}

/** Where the month / year drop-downs go: keep the view and the day. */
export function jumpHref(
	view: CalendarView,
	anchor: Ymd,
	year: number,
	month: number,
	cal?: string,
) {
	const date = sameDayIn(anchor, year, month);
	return view === "week" || view === "day"
		? calendarHref({ view, date, cal })
		: calendarHref({ view, month: date.slice(0, 7), cal });
}

/** The ticked calendar ids from `?cal=`, or undefined for "all". */
export function parseCalParam(
	raw: string | undefined,
	validIds: string[],
): string[] | undefined {
	if (!raw) return undefined;
	const valid = new Set(validIds);
	const picked = [...new Set(raw.split(","))].filter((id) => valid.has(id));
	if (picked.length === 0 || picked.length === validIds.length) {
		return undefined;
	}
	// Keep the calendars' own order so links are stable.
	return validIds.filter((id) => picked.includes(id));
}

/** `?cal=` value for a set of ticked ids (undefined = all). */
export function calParam(ids: string[] | undefined): string | undefined {
	return ids?.length ? ids.join(",") : undefined;
}

/**
 * Tick or untick one calendar. Unticking the last ticked one, or ticking
 * the last unticked one, goes back to "all".
 */
export function toggleCal(
	selected: string[] | undefined,
	id: string,
	allIds: string[],
): string[] | undefined {
	const current = selected ?? allIds;
	const next = current.includes(id)
		? current.filter((x) => x !== id)
		: [...current, id];
	if (next.length === 0 || next.length === allIds.length) return undefined;
	return allIds.filter((x) => next.includes(x));
}

/** Years in the jump list: 2 back … 5 ahead of today, plus the one shown. */
export function yearOptions(thisYear: number, shown: number): number[] {
	const out: number[] = [];
	for (let y = thisYear - 2; y <= thisYear + 5; y++) out.push(y);
	if (!out.includes(shown)) out.push(shown);
	return out.sort((a, b) => a - b);
}

/** Same day of the month in another month (clamped: Jan 31 → Feb 28). */
export function sameDayIn(anchor: Ymd, year: number, month: number): Ymd {
	const last = Number(ymd(year, month + 1, 0).slice(8));
	return ymd(year, month, Math.min(Number(anchor.slice(8)), last));
}

export const MONTH_NAMES = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];
