import { describe, expect, it } from "vitest";
import {
	describeRule,
	expandDates,
	formatRule,
	formFromRule,
	MAX_OCCURRENCES,
	nthOf,
	nthWeekday,
	parseRule,
	repeatOptions,
	ruleFromForm,
} from "../recurrence";

describe("rules round-trip", () => {
	it("formats and parses", () => {
		for (const text of [
			"FREQ=WEEKLY;BYDAY=SU;UNTIL=20271231",
			"FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10",
			"FREQ=MONTHLY;BYDAY=1SU;COUNT=12",
			"FREQ=MONTHLY;BYDAY=-1FR;COUNT=3",
			"FREQ=MONTHLY;BYMONTHDAY=31;COUNT=5",
			"FREQ=DAILY;COUNT=21",
			"FREQ=YEARLY;UNTIL=20300101",
		]) {
			const r = parseRule(text);
			expect(r).not.toBeNull();
			if (r) expect(formatRule(r)).toBe(text);
		}
	});

	it("rejects junk and endless rules", () => {
		expect(parseRule("FREQ=HOURLY;COUNT=2")).toBeNull();
		expect(parseRule("FREQ=WEEKLY;BYDAY=XX;COUNT=2")).toBeNull();
		expect(parseRule("FREQ=WEEKLY;BYDAY=SU")).toBeNull();
		expect(parseRule("FREQ=DAILY;INTERVAL=0;COUNT=2")).toBeNull();
	});
});

describe("expandDates", () => {
	it("weekly on Sunday until a date", () => {
		const r = parseRule("FREQ=WEEKLY;BYDAY=SU;UNTIL=20270131");
		expect(r && expandDates(r, "2027-01-03")).toEqual([
			"2027-01-03",
			"2027-01-10",
			"2027-01-17",
			"2027-01-24",
			"2027-01-31",
		]);
	});

	it("every 2 weeks on Mon and Wed, a count", () => {
		const r = parseRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=4");
		expect(r && expandDates(r, "2027-01-04")).toEqual([
			"2027-01-04",
			"2027-01-06",
			"2027-01-18",
			"2027-01-20",
		]);
	});

	it("starts on the next matching day when the first isn't one", () => {
		const r = parseRule("FREQ=WEEKLY;BYDAY=TU;COUNT=2");
		expect(r && expandDates(r, "2027-01-03")).toEqual([
			"2027-01-05",
			"2027-01-12",
		]);
	});

	it("monthly first Sunday and last Friday", () => {
		const first = parseRule("FREQ=MONTHLY;BYDAY=1SU;COUNT=3");
		expect(first && expandDates(first, "2027-01-03")).toEqual([
			"2027-01-03",
			"2027-02-07",
			"2027-03-07",
		]);
		const last = parseRule("FREQ=MONTHLY;BYDAY=-1FR;COUNT=2");
		expect(last && expandDates(last, "2027-01-29")).toEqual([
			"2027-01-29",
			"2027-02-26",
		]);
	});

	it("skips months without the day", () => {
		const r = parseRule("FREQ=MONTHLY;BYMONTHDAY=31;COUNT=3");
		expect(r && expandDates(r, "2027-01-31")).toEqual([
			"2027-01-31",
			"2027-03-31",
			"2027-05-31",
		]);
	});

	it("yearly Feb 29 only in leap years; daily never runs away", () => {
		const r = parseRule("FREQ=YEARLY;COUNT=2");
		expect(r && expandDates(r, "2028-02-29")).toEqual(["2028-02-29"]); // 2032 is past the 2-year cap
		const d = parseRule("FREQ=DAILY;COUNT=5000");
		expect(d && expandDates(d, "2027-01-01").length).toBe(MAX_OCCURRENCES);
	});
});

describe("form choices", () => {
	it("offers Google-style labels for the start date", () => {
		const labels = repeatOptions("2027-01-03").map((o) => o.label);
		expect(labels).toContain("Every week on Sunday");
		expect(labels).toContain("Every month on the first Sunday");
		expect(repeatOptions("2027-01-31").map((o) => o.label)).toContain(
			"Every month on the last Sunday",
		);
	});

	it("maps form ↔ rule and describes it", () => {
		const r = ruleFromForm(
			{ repeat: "weekly", days: [], ends: "until", until: "2027-12-31" },
			"2027-01-03",
		);
		expect(r && formatRule(r)).toBe("FREQ=WEEKLY;BYDAY=SU;UNTIL=20271231");
		expect(r && describeRule(r)).toBe(
			"Every week on Sunday, until Dec 31, 2027",
		);
		expect(r && formFromRule(r, "2027-01-03")).toMatchObject({
			repeat: "weekly",
			ends: "until",
		});
		const c = ruleFromForm(
			{ repeat: "custom", days: [3, 1], ends: "count", count: 8 },
			"2027-01-04",
		);
		expect(c && describeRule(c)).toBe(
			"Every week on Monday, Wednesday, 8 times",
		);
		expect(nthWeekday(2027, 2, 5, 0)).toBeNull();
		expect(nthOf("2027-01-24")).toBe(4);
	});
});
