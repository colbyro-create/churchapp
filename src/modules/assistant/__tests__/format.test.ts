import { describe, expect, it } from "vitest";
import { dayRange, displayName, localDay, whenText } from "../format";

const TZ = "America/Chicago";

describe("whenText", () => {
	it("says timed events in church time", () => {
		expect(
			whenText(
				new Date("2026-12-19T14:00:00Z"),
				new Date("2026-12-19T15:30:00Z"),
				false,
				TZ,
			),
		).toBe("Sat, Dec 19, 2026, 8:00 AM – 9:30 AM");
		expect(whenText(new Date("2026-12-20T16:00:00Z"), null, false, TZ)).toBe(
			"Sun, Dec 20, 2026, 10:00 AM",
		);
	});
	it("says all-day and multi-day events", () => {
		const start = new Date("2027-01-08T06:00:00Z"); // local midnight
		expect(whenText(start, new Date("2027-01-09T06:00:00Z"), true, TZ)).toBe(
			"Fri, Jan 8, 2027 (all day)",
		);
		expect(whenText(start, new Date("2027-01-11T06:00:00Z"), true, TZ)).toBe(
			"Fri, Jan 8, 2027 – Sun, Jan 10, 2027 (all day)",
		);
	});
});

describe("dayRange", () => {
	it("covers whole local days", () => {
		const { start, end } = dayRange("2026-12-19", "2026-12-20", TZ);
		expect(start.toISOString()).toBe("2026-12-19T06:00:00.000Z");
		expect(end.toISOString()).toBe("2026-12-21T06:00:00.000Z");
	});
	it("refuses backwards and very long ranges", () => {
		expect(() => dayRange("2026-12-20", "2026-12-19", TZ)).toThrow();
		expect(() => dayRange("2026-01-01", "2026-12-31", TZ)).toThrow(/120 days/);
	});
});

it("names and days", () => {
	expect(
		displayName({ firstName: "Michael", nickname: "Mike", lastName: "T" }),
	).toBe("Mike T");
	expect(localDay(new Date("2026-12-16T05:30:00Z"), TZ)).toBe("2026-12-15");
});
