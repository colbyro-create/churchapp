// Group sessions (docs/07 § 141) — pure date rules, no DB.
//
// A session is a church-wide term small groups follow (Heart City runs four
// a year: Winter, Spring, Summer, Fall). Dates are church calendar days as
// "YYYY-MM-DD" keys. Weeks count from the session's first day, so a session
// from Sunday Jan 17 to Sunday Mar 14 is "8 weeks" (week 8 = Mar 7 – Mar 14).

import { addDays } from "./events-rules";

export type SessionDates = {
	startsOn: string;
	endsOn: string;
	/** Sign-ups shown from this day; null → SIGNUP_LEAD_DAYS before the start. */
	signupsOpenOn: string | null;
};

/** Default: groups for the next session show this many days before it starts. */
export const SIGNUP_LEAD_DAYS = 21;

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
	const [ay, am, ad] = a.split("-").map(Number);
	const [by, bm, bd] = b.split("-").map(Number);
	return Math.round(
		(Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000,
	);
}

/** How many weeks the session runs (at least 1). */
export function sessionWeeks(s: Pick<SessionDates, "startsOn" | "endsOn">) {
	return Math.max(1, Math.ceil(daysBetween(s.startsOn, s.endsOn) / 7));
}

/** Week number on a day inside the session (1-based, capped), else null. */
export function weekOfSession(
	s: Pick<SessionDates, "startsOn" | "endsOn">,
	today: string,
): number | null {
	if (today < s.startsOn || today > s.endsOn) return null;
	return Math.min(
		sessionWeeks(s),
		Math.floor(daysBetween(s.startsOn, today) / 7) + 1,
	);
}

export function signupsOpenOn(s: SessionDates): string {
	return s.signupsOpenOn ?? addDays(s.startsOn, -SIGNUP_LEAD_DAYS);
}

export type SessionStatus = "later" | "signups" | "running" | "done";

export function sessionStatus(s: SessionDates, today: string): SessionStatus {
	if (today > s.endsOn) return "done";
	if (today >= s.startsOn) return "running";
	if (today >= signupsOpenOn(s)) return "signups";
	return "later";
}

/**
 * The session running today (if any) and the next one to start. "focus" is
 * the one Find a group is about: the running one, else the next one once
 * its sign-ups are open, else the next one anyway.
 */
export function sessionsAround<T extends SessionDates>(
	sessions: T[],
	today: string,
): { current: T | null; next: T | null; focus: T | null } {
	const sorted = [...sessions].sort((a, b) =>
		a.startsOn.localeCompare(b.startsOn),
	);
	const current =
		sorted.find((s) => sessionStatus(s, today) === "running") ?? null;
	const next = sorted.find((s) => s.startsOn > today) ?? null;
	return { current, next, focus: current ?? next };
}

/** Problems with a session's dates, in plain words (null = fine). */
export function sessionDatesProblem(s: SessionDates): string | null {
	if (s.endsOn <= s.startsOn)
		return "The last day must be after the first day.";
	if (daysBetween(s.startsOn, s.endsOn) > 366)
		return "A session can't be longer than a year.";
	if (s.signupsOpenOn && s.signupsOpenOn > s.startsOn)
		return "Sign-ups must open on or before the first day.";
	return null;
}

/** True when two sessions share at least one day. */
export function sessionsOverlap(
	a: Pick<SessionDates, "startsOn" | "endsOn">,
	b: Pick<SessionDates, "startsOn" | "endsOn">,
): boolean {
	return a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;
}

/** "Jan 17 – Mar 14" (adds the year when the dates aren't this year). */
export function sessionRangeLabel(
	s: Pick<SessionDates, "startsOn" | "endsOn">,
	thisYear?: number,
): string {
	const fmt = (key: string, withYear: boolean) => {
		const [y, m, d] = key.split("-").map(Number);
		return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			timeZone: "UTC",
			...(withYear ? { year: "numeric" } : {}),
		});
	};
	const endYear = Number(s.endsOn.slice(0, 4));
	const showYear = thisYear !== undefined && endYear !== thisYear;
	return `${fmt(s.startsOn, false)} – ${fmt(s.endsOn, showYear)}`;
}

/** "Sun, Jan 17" style day label. */
export function dayLabel(key: string): string {
	const [y, m, d] = key.split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
}

/**
 * Meeting days for a group inside a session: its weekday (weekly / every
 * other week / monthly "nth weekday"), from the first day to the last.
 */
export function sessionMeetingDays(
	pattern: { every: "weekly" | "biweekly" | "monthly"; day: number },
	s: Pick<SessionDates, "startsOn" | "endsOn">,
	meetingDates: (p: typeof pattern, fromKey: string, count: number) => string[],
): string[] {
	return meetingDates(pattern, s.startsOn, 60).filter((d) => d <= s.endsOn);
}

/** Heart City's 2027 small group calendar (pastor, Dec 29 2026). */
export const SUGGESTED_2027: {
	name: string;
	startsOn: string;
	endsOn: string;
}[] = [
	{ name: "Winter Groups", startsOn: "2027-01-17", endsOn: "2027-03-14" },
	{ name: "Spring Groups", startsOn: "2027-03-28", endsOn: "2027-05-23" },
	{ name: "Summer Groups", startsOn: "2027-08-01", endsOn: "2027-10-03" },
	{ name: "Fall Groups", startsOn: "2027-10-17", endsOn: "2027-12-12" },
];
