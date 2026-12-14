import { describe, expect, it } from "vitest";
import {
	calendarHref,
	calParam,
	jumpHref,
	parseCalParam,
	sameDayIn,
	toggleCal,
	yearOptions,
} from "../nav";

const ALL = ["a", "b", "c"];

describe("parseCalParam", () => {
	it("missing or empty means all", () => {
		expect(parseCalParam(undefined, ALL)).toBeUndefined();
		expect(parseCalParam("", ALL)).toBeUndefined();
	});
	it("keeps known ids in calendar order, drops unknown + duplicates", () => {
		expect(parseCalParam("c,x,a,c", ALL)).toEqual(["a", "c"]);
	});
	it("every calendar ticked, or none valid, means all", () => {
		expect(parseCalParam("a,b,c", ALL)).toBeUndefined();
		expect(parseCalParam("x,y", ALL)).toBeUndefined();
	});
});

describe("toggleCal", () => {
	it("unticks one from all", () => {
		expect(toggleCal(undefined, "b", ALL)).toEqual(["a", "c"]);
	});
	it("ticks one back in calendar order", () => {
		expect(toggleCal(["c"], "a", ALL)).toEqual(["a", "c"]);
	});
	it("ticking the last missing one goes back to all", () => {
		expect(toggleCal(["a", "c"], "b", ALL)).toBeUndefined();
	});
	it("unticking the only ticked one goes back to all", () => {
		expect(toggleCal(["a"], "a", ALL)).toBeUndefined();
	});
	it("joins for the URL", () => {
		expect(calParam(["a", "c"])).toBe("a,c");
		expect(calParam(undefined)).toBeUndefined();
	});
});

describe("month / year jump", () => {
	it("year list runs 2 back to 5 ahead and includes the shown year", () => {
		expect(yearOptions(2026, 2026)).toEqual([
			2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031,
		]);
		expect(yearOptions(2026, 2040).at(-1)).toBe(2040);
	});
	it("keeps the day, clamped to the month", () => {
		expect(sameDayIn("2026-12-31", 2027, 2)).toBe("2027-02-28");
		expect(sameDayIn("2026-12-31", 2028, 2)).toBe("2028-02-29");
		expect(sameDayIn("2026-12-14", 2027, 6)).toBe("2027-06-14");
	});
	it("month and list views go to the month; week and day keep the day", () => {
		expect(jumpHref("month", "2026-12-14", 2027, 1)).toBe(
			"/calendar?month=2027-01",
		);
		expect(jumpHref("list", "2026-12-14", 2027, 1, "a,b")).toBe(
			calendarHref({ view: "list", month: "2027-01", cal: "a,b" }),
		);
		expect(jumpHref("week", "2026-12-31", 2027, 2)).toBe(
			"/calendar?date=2027-02-28&view=week",
		);
	});
});
