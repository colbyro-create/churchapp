// Turn the event form's local dates/times into stored UTC instants and
// back. Pure; unit-tested.
//
// All-day events are stored as local midnight of the first day →
// local midnight of the day after the last day (so they sort and
// overlap like any other event).

import { formatInCampusTz, fromCampusLocal } from "@/lib/date/campus-tz";
import { addDays, dayOf, startOfDay } from "./grid";
import type { EventForm } from "./schema";

export type Timing = { startsAt: Date; endsAt: Date | null; allDay: boolean };
export type TimingError = {
	field: "startTime" | "endDate" | "endTime";
	message: string;
};

export function formToTiming(f: EventForm, tz: string): Timing | TimingError {
	if (f.allDay) {
		const last = f.endDate ?? f.startDate;
		if (last < f.startDate) {
			return {
				field: "endDate",
				message: "The last day can't be before the first day.",
			};
		}
		return {
			allDay: true,
			startsAt: startOfDay(f.startDate, tz),
			endsAt: startOfDay(addDays(last, 1), tz),
		};
	}
	if (!f.startTime)
		return { field: "startTime", message: "Pick a start time." };
	const startsAt = fromCampusLocal(`${f.startDate}T${f.startTime}`, tz);
	if (!f.endTime) {
		if (f.endDate && f.endDate !== f.startDate) {
			return { field: "endTime", message: "Pick an end time." };
		}
		return { allDay: false, startsAt, endsAt: null };
	}
	const endsAt = fromCampusLocal(
		`${f.endDate ?? f.startDate}T${f.endTime}`,
		tz,
	);
	if (endsAt <= startsAt) {
		return { field: "endTime", message: "The end has to be after the start." };
	}
	return { allDay: false, startsAt, endsAt };
}

export function isTimingError(t: Timing | TimingError): t is TimingError {
	return "field" in t;
}

/** Form values for editing a stored event. */
export function timingToForm(t: Timing, tz: string) {
	if (t.allDay) {
		const end = t.endsAt
			? dayOf(new Date(t.endsAt.getTime() - 1), tz)
			: dayOf(t.startsAt, tz);
		return {
			allDay: true,
			startDate: dayOf(t.startsAt, tz),
			startTime: "",
			endDate: end,
			endTime: "",
		};
	}
	const s = formatInCampusTz(t.startsAt, tz, "inputDatetimeLocal");
	const e = t.endsAt
		? formatInCampusTz(t.endsAt, tz, "inputDatetimeLocal")
		: "";
	return {
		allDay: false,
		startDate: s.slice(0, 10),
		startTime: s.slice(11),
		endDate: e.slice(0, 10),
		endTime: e.slice(11),
	};
}

/** "7:00 PM", "7:00 – 8:30 PM", "All day", "Dec 11 – 13". */
export function describeTiming(t: Timing, tz: string): string {
	if (t.allDay) {
		const first = dayOf(t.startsAt, tz);
		const last = t.endsAt ? dayOf(new Date(t.endsAt.getTime() - 1), tz) : first;
		if (first === last || !t.endsAt) return "All day";
		const fmt = (d: Date) =>
			formatInCampusTz(d, tz, "date").replace(/, \d{4}$/, "");
		return `All day, ${fmt(t.startsAt)} – ${fmt(new Date(t.endsAt.getTime() - 1))}`;
	}
	const start = formatInCampusTz(t.startsAt, tz, "time");
	if (!t.endsAt) return start;
	const end = formatInCampusTz(t.endsAt, tz, "time");
	if (dayOf(t.startsAt, tz) !== dayOf(t.endsAt, tz)) {
		return `${start} – ${formatInCampusTz(t.endsAt, tz, "datetime").replace(/, \d{4},/, ",")}`;
	}
	// Drop the first AM/PM when both match: "7:00 – 8:30 PM".
	if (start.slice(-2) === end.slice(-2))
		return `${start.slice(0, -3)} – ${end}`;
	return `${start} – ${end}`;
}
