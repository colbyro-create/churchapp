// Church calendar on the members Events page (docs/07 § 87): events grouped
// by the church-local days they cover, plus the months a Month view can show.
// Pure; unit-tested.

import {
	addDays,
	daysCovered,
	type Span,
	type Ymd,
} from "@/modules/calendar/grid";

/** Group events by every local day they cover, from `first` to `last`. */
export function groupByDay<T extends Span>(
	events: T[],
	tz: string,
	first: Ymd,
	last: Ymd,
): Record<Ymd, T[]> {
	const out: Record<Ymd, T[]> = {};
	for (const e of events) {
		for (const d of daysCovered(e, tz)) {
			if (d < first || d > last) continue;
			if (!out[d]) out[d] = [];
			out[d].push(e);
		}
	}
	return out;
}

/** "2026-12" … "2027-03": every month touched from `first` to `last`. */
export function monthsBetween(first: Ymd, last: Ymd): string[] {
	const out: string[] = [];
	let d = `${first.slice(0, 7)}-01`;
	while (d.slice(0, 7) <= last.slice(0, 7) && out.length < 24) {
		out.push(d.slice(0, 7));
		d = `${addDays(`${d.slice(0, 7)}-28`, 7).slice(0, 7)}-01`;
	}
	return out;
}

/** Every day from `first` to `last`, inclusive. */
export function daysBetween(first: Ymd, last: Ymd): Ymd[] {
	const out: Ymd[] = [];
	for (let d = first; d <= last && out.length < 400; d = addDays(d, 1))
		out.push(d);
	return out;
}
