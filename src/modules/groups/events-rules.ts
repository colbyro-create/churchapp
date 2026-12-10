// Pure rules for group events (docs/07 § 39): meeting dates from the
// schedule, RSVP counts, when reminders are due, attendance numbers.
// Dates are church-calendar "YYYY-MM-DD" keys; no I/O.

/** Add days to a "YYYY-MM-DD" key (calendar math, no time zones). */
export function addDays(key: string, days: number): string {
	const d = new Date(`${key}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

function weekday(key: string): number {
	return new Date(`${key}T12:00:00Z`).getUTCDay();
}

/** Which week of the month a date falls in (1–5). */
function nthOfMonth(key: string): number {
	return Math.ceil(Number(key.slice(8, 10)) / 7);
}

/**
 * The next `count` meeting dates on or after `fromKey`.
 * weekly / biweekly: every 7 / 14 days on that weekday.
 * monthly: the same "nth weekday" as the first date (e.g. 2nd Tuesday);
 * months without a 5th one are skipped.
 */
export function meetingDates(
	pattern: { every: "weekly" | "biweekly" | "monthly"; day: number },
	fromKey: string,
	count: number,
): string[] {
	let first = fromKey;
	while (weekday(first) !== pattern.day) first = addDays(first, 1);
	if (pattern.every !== "monthly") {
		const step = pattern.every === "weekly" ? 7 : 14;
		return Array.from({ length: count }, (_, i) => addDays(first, i * step));
	}
	const nth = nthOfMonth(first);
	const out: string[] = [];
	let cursor = first;
	for (let guard = 0; out.length < count && guard < 400; guard++) {
		if (weekday(cursor) === pattern.day && nthOfMonth(cursor) === nth) {
			out.push(cursor);
		}
		cursor = addDays(cursor, 7);
	}
	return out;
}

export type RsvpCounts = {
	yes: number;
	maybe: number;
	no: number;
	guests: number;
};

export function rsvpCounts(
	rows: { response: "yes" | "maybe" | "no"; guests: number }[],
): RsvpCounts {
	const c: RsvpCounts = { yes: 0, maybe: 0, no: 0, guests: 0 };
	for (const r of rows) {
		c[r.response] += 1;
		if (r.response !== "no") c.guests += r.guests;
	}
	return c;
}

/** Send the RSVP reminder today? (today = start date − N days, or later but before it starts) */
export function reminderDue(
	e: {
		reminderDaysBefore: number | null;
		reminderSentAt: Date | null;
		canceled: boolean;
		startKey: string;
	},
	todayKey: string,
): boolean {
	if (e.reminderDaysBefore === null || e.reminderSentAt || e.canceled) {
		return false;
	}
	return (
		todayKey >= addDays(e.startKey, -e.reminderDaysBefore) &&
		todayKey <= e.startKey
	);
}

/** Nudge leaders: the meeting ended (in the last 7 days) and no attendance yet. */
export function attendanceNudgeDue(
	e: {
		groupWantsIt: boolean;
		attendanceTakenAt: Date | null;
		attendanceReminderSentAt: Date | null;
		canceled: boolean;
		endsAt: Date;
	},
	now: Date,
): boolean {
	if (!e.groupWantsIt || e.attendanceTakenAt || e.attendanceReminderSentAt) {
		return false;
	}
	if (e.canceled) return false;
	const age = now.getTime() - e.endsAt.getTime();
	return age > 0 && age < 7 * 24 * 3600 * 1000;
}

/** Share of the roster that came, 0–100 (visitors not counted). */
export function attendanceRate(
	present: number,
	rosterSize: number,
): number | null {
	if (rosterSize === 0) return null;
	return Math.round((present / rosterSize) * 100);
}
