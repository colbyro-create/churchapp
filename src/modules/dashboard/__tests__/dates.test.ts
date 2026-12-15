import { describe, expect, it } from "vitest";
import {
	ageOn,
	daysUntilNextBirthday,
	formatUpcomingDay,
	isProtectedMinor,
	ordinal,
	shortYmd,
	unplannedSundays,
} from "../dates";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("dashboard dates", () => {
	it("computes age around the birthday", () => {
		expect(ageOn(d("2000-12-10"), d("2026-12-09"))).toBe(25);
		expect(ageOn(d("2000-12-10"), d("2026-12-10"))).toBe(26);
	});

	it("treats 18 and under as protected", () => {
		expect(isProtectedMinor(d("2008-06-01"), d("2026-12-04"))).toBe(true); // 18
		expect(isProtectedMinor(d("2007-06-01"), d("2026-12-04"))).toBe(false); // 19
		expect(isProtectedMinor(null, d("2026-12-04"))).toBe(false);
	});

	it("counts days to the next birthday, wrapping the year", () => {
		expect(daysUntilNextBirthday(d("1990-12-04"), d("2026-12-04"))).toBe(0);
		expect(daysUntilNextBirthday(d("1990-12-05"), d("2026-12-04"))).toBe(1);
		expect(daysUntilNextBirthday(d("1990-01-01"), d("2026-12-31"))).toBe(1);
	});

	it("moves Feb 29 birthdays to Feb 28 in non-leap years", () => {
		expect(daysUntilNextBirthday(d("2000-02-29"), d("2027-02-27"))).toBe(1);
	});

	it("formats nearby days", () => {
		expect(formatUpcomingDay(0, d("2026-12-04"))).toBe("Today");
		expect(formatUpcomingDay(1, d("2026-12-04"))).toBe("Tomorrow");
		expect(formatUpcomingDay(8, d("2026-12-04"))).toBe("Dec 12");
	});
});

describe("ordinal", () => {
	it("handles teens and tens", () => {
		expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(
			[
				"1st",
				"2nd",
				"3rd",
				"4th",
				"11th",
				"12th",
				"13th",
				"21st",
				"22nd",
				"23rd",
				"101st",
				"111th",
			],
		);
	});
});

describe("unplannedSundays", () => {
	const tz = "America/Chicago";
	it("lists Sundays with no plan, starting this week", () => {
		// Tue Dec 15 2026; plan on Sun Dec 20 10am local only.
		const today = new Date("2026-12-15T15:00:00Z");
		const plans = [new Date("2026-12-20T16:00:00Z")];
		expect(unplannedSundays(plans, today, tz, 4)).toEqual([
			"2026-12-27",
			"2027-01-03",
			"2027-01-10",
		]);
	});
	it("counts today when it is Sunday, using the local date", () => {
		// Sun Dec 20, 11pm local = Dec 21 05:00 UTC.
		const today = new Date("2026-12-21T05:00:00Z");
		expect(unplannedSundays([], today, tz, 1)).toEqual(["2026-12-20"]);
		expect(shortYmd("2026-12-20")).toBe("Dec 20");
	});
});
