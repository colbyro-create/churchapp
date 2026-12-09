import { describe, expect, it } from "vitest";
import {
	addDays,
	dayOf,
	daysCovered,
	isYmd,
	monthGrid,
	parseMonth,
	shiftMonth,
	startOfDay,
} from "../grid";

const tz = "America/Chicago";

describe("grid helpers", () => {
	it("month grid starts on Sunday and covers the month", () => {
		const weeks = monthGrid(2026, 12);
		expect(weeks[0][0]).toBe("2026-11-29");
		expect(weeks.at(-1)?.at(-1)).toBe("2027-01-02");
		expect(weeks.every((w) => w.length === 7)).toBe(true);
		// February 2026 starts on Sunday and fits in 4 weeks.
		expect(monthGrid(2026, 2)).toHaveLength(4);
	});

	it("parses and shifts months safely", () => {
		expect(parseMonth("2026-12")).toEqual({ year: 2026, month: 12 });
		expect(parseMonth("2026-13")).toBeNull();
		expect(parseMonth("x")).toBeNull();
		expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
		expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
		expect(isYmd("2026-02-29")).toBe(false);
		expect(isYmd("2024-02-29")).toBe(true);
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
	});

	it("converts local days across daylight saving", () => {
		expect(startOfDay("2026-07-01", tz).toISOString()).toBe(
			"2026-07-01T05:00:00.000Z",
		);
		expect(startOfDay("2026-12-01", tz).toISOString()).toBe(
			"2026-12-01T06:00:00.000Z",
		);
		// 11pm Chicago on Dec 9 is already Dec 10 in UTC — still Dec 9 here.
		expect(dayOf(new Date("2026-12-10T05:00:00Z"), tz)).toBe("2026-12-09");
	});

	it("days an event covers", () => {
		const s = (iso: string) => new Date(iso);
		expect(
			daysCovered(
				{ startsAt: s("2026-12-09T15:00:00Z"), endsAt: null, allDay: false },
				tz,
			),
		).toEqual(["2026-12-09"]);
		// All-day Fri–Sun: ends at local midnight Monday.
		expect(
			daysCovered(
				{
					startsAt: startOfDay("2026-12-11", tz),
					endsAt: startOfDay("2026-12-14", tz),
					allDay: true,
				},
				tz,
			),
		).toEqual(["2026-12-11", "2026-12-12", "2026-12-13"]);
		// Late-night event running past midnight covers two days.
		expect(
			daysCovered(
				{
					startsAt: s("2026-12-10T03:00:00Z"),
					endsAt: s("2026-12-10T07:00:00Z"),
					allDay: false,
				},
				tz,
			),
		).toEqual(["2026-12-09", "2026-12-10"]);
	});
});
