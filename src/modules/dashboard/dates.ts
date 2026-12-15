// Pure date helpers for dashboard cards (unit-tested; no DB).
// Birthdates are stored as calendar dates (@db.Date → midnight UTC), so all
// math here uses UTC month/day.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole years old on `today`. */
export function ageOn(birthdate: Date, today: Date): number {
	let age = today.getUTCFullYear() - birthdate.getUTCFullYear();
	const beforeBirthday =
		today.getUTCMonth() < birthdate.getUTCMonth() ||
		(today.getUTCMonth() === birthdate.getUTCMonth() &&
			today.getUTCDate() < birthdate.getUTCDate());
	if (beforeBirthday) age -= 1;
	return age;
}

/** People 18 and under are protected (docs/07): only admins/staff see them. */
export function isProtectedMinor(birthdate: Date | null, today: Date): boolean {
	if (!birthdate) return false;
	return ageOn(birthdate, today) <= 18;
}

/**
 * Days from `today` until the next birthday (0 = today). Feb 29 birthdays
 * fall on Feb 28 in non-leap years.
 */
export function daysUntilNextBirthday(birthdate: Date, today: Date): number {
	const start = Date.UTC(
		today.getUTCFullYear(),
		today.getUTCMonth(),
		today.getUTCDate(),
	);
	const next = (year: number) => {
		const month = birthdate.getUTCMonth();
		let day = birthdate.getUTCDate();
		const isLeap = (y: number) =>
			(y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
		if (month === 1 && day === 29 && !isLeap(year)) day = 28;
		return Date.UTC(year, month, day);
	};
	let candidate = next(today.getUTCFullYear());
	if (candidate < start) candidate = next(today.getUTCFullYear() + 1);
	return Math.round((candidate - start) / DAY_MS);
}

/** "Today", "Tomorrow", or "Dec 12". */
export function formatUpcomingDay(daysAway: number, today: Date): string {
	if (daysAway === 0) return "Today";
	if (daysAway === 1) return "Tomorrow";
	const d = new Date(today.getTime() + daysAway * DAY_MS);
	return d.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
}

/** 1 → "1st", 12 → "12th", 22 → "22nd". */
export function ordinal(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	const suffix = teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
	return `${n}${suffix}`;
}

/** "2026-12-20" for `d` as seen in `timezone`. */
export function localYmd(d: Date, timezone: string): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(d);
}

/**
 * The next `weeks` Sundays (from today, today included if it is Sunday) that
 * have no plan, as "YYYY-MM-DD" local dates. Pure; the Home card uses it to
 * warn about gaps in the service plans.
 */
export function unplannedSundays(
	planStarts: Date[],
	today: Date,
	timezone: string,
	weeks = 10,
): string[] {
	const planned = new Set(planStarts.map((d) => localYmd(d, timezone)));
	const [y, m, d] = localYmd(today, timezone).split("-").map(Number);
	const start = new Date(Date.UTC(y, m - 1, d));
	start.setUTCDate(start.getUTCDate() + ((7 - start.getUTCDay()) % 7));
	const out: string[] = [];
	for (let i = 0; i < weeks; i++) {
		const day = new Date(start.getTime() + i * 7 * DAY_MS);
		const ymd = day.toISOString().slice(0, 10);
		if (!planned.has(ymd)) out.push(ymd);
	}
	return out;
}

/** "Dec 27" for a "YYYY-MM-DD" date. */
export function shortYmd(ymd: string): string {
	return new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
}
