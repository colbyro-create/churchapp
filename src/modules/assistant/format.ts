// How the Claude connector writes dates and names (docs/07 § 105). Pure;
// unit-tested. Everything is in the church's own time zone, in words Claude
// can read back to a person.

import { formatInTimeZone } from "date-fns-tz";
import { addDays, startOfDay } from "@/modules/calendar/grid";

/** "Sun, Dec 20, 2026, 10:30 AM" (or no time when all day). */
export function whenText(
	startsAt: Date,
	endsAt: Date | null,
	allDay: boolean,
	tz: string,
): string {
	const day = (d: Date) => formatInTimeZone(d, tz, "EEE, MMM d, yyyy");
	const time = (d: Date) => formatInTimeZone(d, tz, "h:mm a");
	if (allDay) {
		if (!endsAt) return `${day(startsAt)} (all day)`;
		// All-day ends at the next local midnight.
		const last = new Date(endsAt.getTime() - 1);
		return day(last) === day(startsAt)
			? `${day(startsAt)} (all day)`
			: `${day(startsAt)} – ${day(last)} (all day)`;
	}
	if (!endsAt) return `${day(startsAt)}, ${time(startsAt)}`;
	return day(endsAt) === day(startsAt)
		? `${day(startsAt)}, ${time(startsAt)} – ${time(endsAt)}`
		: `${day(startsAt)}, ${time(startsAt)} – ${day(endsAt)}, ${time(endsAt)}`;
}

/** "2026-12-20" in the church's time zone. */
export function localDay(d: Date, tz: string): string {
	return formatInTimeZone(d, tz, "yyyy-MM-dd");
}

/** "Mike Thompson" (nickname wins over first name). */
export function displayName(p: {
	firstName: string;
	nickname?: string | null;
	lastName: string;
}): string {
	return `${p.nickname?.trim() || p.firstName} ${p.lastName}`.trim();
}

/**
 * Midnight-to-midnight range for a list of days, in the church's zone:
 * from `from` (inclusive) through `to` (inclusive). Throws past 120 days.
 */
export function dayRange(
	from: string,
	to: string,
	tz: string,
): { start: Date; end: Date } {
	const start = startOfDay(from, tz);
	const end = startOfDay(addDays(to, 1), tz);
	if (end <= start) throw new RangeError("The end date is before the start.");
	if (end.getTime() - start.getTime() > 121 * 86_400_000) {
		throw new RangeError("Ask for 120 days or fewer at a time.");
	}
	return { start, end };
}
