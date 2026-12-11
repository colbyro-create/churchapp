// Timezone-aware helpers for rendering and parsing service times.
//
// All Dates in the database are UTC. Rendering in a campus's local timezone
// is the ONE PLACE app code should do tz conversion — do not reach for
// `new Date(isoString)` for display, always go through this module. See
// docs/06 § Top technical risks (timezone bugs).
//
// Thin wrapper around date-fns-tz so we can swap the underlying library
// in one place if we ever need to.

import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

/**
 * Convert a "naive" local datetime string (e.g., from `<input type="datetime-local">`)
 * interpreted as `timezone` into a UTC Date suitable for DB storage.
 *
 * Example: `fromCampusLocal("2026-04-26T10:00", "America/Chicago")`
 *   → Date at 2026-04-26T15:00Z (during CDT) or 16:00Z (during CST).
 */
export function fromCampusLocal(localInput: string, timezone: string): Date {
	return fromZonedTime(localInput, timezone);
}

export type CampusTzStyle =
	| "datetime"
	| "date"
	| "time"
	| "long"
	| "longDate"
	| "weekdayDate"
	| "inputDatetimeLocal";

/**
 * Format a UTC Date for display in a campus's local timezone.
 *
 * `style`:
 *  • `"datetime"` → "Apr 26, 2026, 10:00 AM"
 *  • `"date"`     → "Apr 26, 2026"
 *  • `"time"`     → "10:00 AM"
 *  • `"long"`     → "Sunday, April 26, 2026 at 10:00 AM CDT"
 *  • `"longDate"` → "April 26, 2026"
 *  • `"weekdayDate"` → "Sunday 4/26/2026"
 *  • `"inputDatetimeLocal"` → "2026-04-26T10:00"
 *     (for pre-filling `<input type="datetime-local">`)
 */
export function formatInCampusTz(
	utcDate: Date,
	timezone: string,
	style: CampusTzStyle = "datetime",
): string {
	const patterns: Record<CampusTzStyle, string> = {
		datetime: "MMM d, yyyy, h:mm a",
		date: "MMM d, yyyy",
		time: "h:mm a",
		long: "EEEE, MMMM d, yyyy 'at' h:mm a zzz",
		longDate: "MMMM d, yyyy",
		weekdayDate: "EEEE M/d/yyyy",
		inputDatetimeLocal: "yyyy-MM-dd'T'HH:mm",
	};
	return formatInTimeZone(utcDate, timezone, patterns[style]);
}
