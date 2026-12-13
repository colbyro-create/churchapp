// When a registration on its own happens (docs/07 § 79). Pure; unit-tested.
// Typed as a start day, optional start time, optional end day and end time.
// No start time = all day (stored like all-day calendar events: midnight of
// the first day to midnight after the last day, church time).

import { fromCampusLocal } from "@/lib/date/campus-tz";
import { addDays, dayOf } from "@/modules/calendar/grid";

export type WhenInput = {
	startDate?: string;
	startTime?: string;
	endDate?: string;
	endTime?: string;
};

export type When = {
	startsAt: Date | null;
	endsAt: Date | null;
	allDay: boolean;
};

export type WhenResult =
	| { ok: true; when: When }
	| { ok: false; field: keyof WhenInput; message: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

export function parseWhen(i: WhenInput, tz: string): WhenResult {
	const sd = i.startDate?.trim() ?? "";
	const st = i.startTime?.trim() ?? "";
	const ed = i.endDate?.trim() ?? "";
	const et = i.endTime?.trim() ?? "";
	if (!sd) {
		if (st || ed || et) {
			return { ok: false, field: "startDate", message: "Pick the first day." };
		}
		return { ok: true, when: { startsAt: null, endsAt: null, allDay: false } };
	}
	if (!DAY.test(sd)) {
		return { ok: false, field: "startDate", message: "Pick the first day." };
	}
	if (ed && !DAY.test(ed)) {
		return { ok: false, field: "endDate", message: "Pick the last day." };
	}
	if (ed && ed < sd) {
		return {
			ok: false,
			field: "endDate",
			message: "The last day can't be before the first.",
		};
	}
	if (!st) {
		if (et) {
			return {
				ok: false,
				field: "startTime",
				message: "Add a start time, or clear the end time for all day.",
			};
		}
		return {
			ok: true,
			when: {
				startsAt: fromCampusLocal(`${sd}T00:00`, tz),
				endsAt: fromCampusLocal(`${addDays(ed || sd, 1)}T00:00`, tz),
				allDay: true,
			},
		};
	}
	if (!TIME.test(st) || (et && !TIME.test(et))) {
		return { ok: false, field: "startTime", message: "Pick a time." };
	}
	const startsAt = fromCampusLocal(`${sd}T${st}`, tz);
	const endsAt = et ? fromCampusLocal(`${ed || sd}T${et}`, tz) : null;
	if (endsAt && endsAt <= startsAt) {
		return {
			ok: false,
			field: "endTime",
			message: "It has to end after it starts.",
		};
	}
	return { ok: true, when: { startsAt, endsAt, allDay: false } };
}

/** The form's values back from what's stored. */
export function whenFields(w: When, tz: string): Required<WhenInput> {
	if (!w.startsAt)
		return { startDate: "", startTime: "", endDate: "", endTime: "" };
	const time = (d: Date) =>
		d.toLocaleTimeString("en-GB", {
			timeZone: tz,
			hour: "2-digit",
			minute: "2-digit",
			hour12: false,
		});
	const startDate = dayOf(w.startsAt, tz);
	if (w.allDay) {
		const last = w.endsAt
			? dayOf(new Date(w.endsAt.getTime() - 1), tz)
			: startDate;
		return {
			startDate,
			startTime: "",
			endDate: last === startDate ? "" : last,
			endTime: "",
		};
	}
	const endDay = w.endsAt ? dayOf(w.endsAt, tz) : "";
	return {
		startDate,
		startTime: time(w.startsAt),
		endDate: endDay && endDay !== startDate ? endDay : "",
		endTime: w.endsAt ? time(w.endsAt) : "",
	};
}
