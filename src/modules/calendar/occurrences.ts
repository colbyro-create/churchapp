// From the event form to the list of occurrences to save. Pure; tested.

import { addDays, type Ymd } from "./grid";
import { expandDates, formatRule, ruleFromForm } from "./recurrence";
import type { EventForm } from "./schema";
import {
	formToTiming,
	isTimingError,
	type Timing,
	type TimingError,
} from "./timing";

export type Plan = { rule: string | null; timings: Timing[] };
export type PlanError = { field: string; message: string };

function daysBetween(a: Ymd, b: Ymd): number {
	return Math.round(
		(Date.parse(`${b}T00:00Z`) - Date.parse(`${a}T00:00Z`)) / 86_400_000,
	);
}

/** The form, moved so it starts on `day` (end moves with it). */
export function shiftForm(f: EventForm, day: Ymd): EventForm {
	const span = f.endDate ? daysBetween(f.startDate, f.endDate) : null;
	return {
		...f,
		startDate: day,
		endDate: span === null ? undefined : addDays(day, span),
	};
}

export function planOccurrences(
	f: EventForm,
	tz: string,
): Plan | PlanError | TimingError {
	const first = formToTiming(f, tz);
	if (isTimingError(first)) return first;
	if (f.repeat === "none") return { rule: null, timings: [first] };
	if (f.repeat === "custom" && f.days.length === 0) {
		return { field: "days", message: "Pick at least one day of the week." };
	}
	if (f.ends === "until" && (!f.until || f.until < f.startDate)) {
		return {
			field: "until",
			message: "The last date has to be on or after the start.",
		};
	}
	if (f.ends === "count" && !f.count)
		return { field: "count", message: "How many times?" };
	const rule = ruleFromForm(f, f.startDate);
	if (!rule) return { rule: null, timings: [first] };
	const dates = expandDates(rule, f.startDate);
	if (dates.length === 0)
		return { field: "until", message: "That never happens — check the dates." };
	const timings: Timing[] = [];
	for (const d of dates) {
		const t = formToTiming(shiftForm(f, d), tz);
		if (isTimingError(t)) return t;
		timings.push(t);
	}
	return { rule: formatRule(rule), timings };
}

export function isPlanError(
	p: Plan | PlanError | TimingError,
): p is PlanError | TimingError {
	return "field" in p;
}
