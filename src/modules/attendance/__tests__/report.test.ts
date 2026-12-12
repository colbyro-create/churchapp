import { describe, expect, it } from "vitest";
import {
	axisTicks,
	buildReport,
	isDayKey,
	parseReportParams,
	periodKey,
	periodKeys,
	periodLabel,
	presetRange,
	reportCsvRows,
	type SessionCounts,
	trend,
	weekStart,
} from "../report";

const TODAY = "2026-12-12"; // a Saturday

describe("days and weeks", () => {
	it("weeks start on Sunday", () => {
		expect(weekStart("2026-12-12")).toBe("2026-12-06");
		expect(weekStart("2026-12-06")).toBe("2026-12-06");
		expect(weekStart("2027-01-02")).toBe("2026-12-27");
	});
	it("checks day keys", () => {
		expect(isDayKey("2026-02-28")).toBe(true);
		expect(isDayKey("2026-02-30")).toBe(false);
		expect(isDayKey("12/6/2026")).toBe(false);
	});
	it("period keys", () => {
		expect(periodKey("2026-12-10", "week")).toBe("2026-12-06");
		expect(periodKey("2026-12-10", "month")).toBe("2026-12");
		expect(periodKey("2026-12-10", "year")).toBe("2026");
		expect(periodLabel("2026-12", "month")).toBe("Dec 2026");
		expect(periodLabel("2026-12-06", "week")).toBe("Week of Dec 6, 2026");
	});
	it("lists every week / month so gaps show", () => {
		expect(periodKeys("2026-11-01", "2026-11-30", "week")).toEqual([
			"2026-11-01",
			"2026-11-08",
			"2026-11-15",
			"2026-11-22",
			"2026-11-29",
		]);
		expect(periodKeys("2025-11-15", "2026-02-01", "month")).toEqual([
			"2025-11",
			"2025-12",
			"2026-01",
			"2026-02",
		]);
		expect(periodKeys("2024-06-01", "2026-01-01", "year")).toEqual([
			"2024",
			"2025",
			"2026",
		]);
	});
	it("days only list days with counts", () => {
		expect(
			periodKeys("2026-12-01", "2026-12-31", "day", [
				"2026-12-06",
				"2026-12-06",
				"2026-11-29",
			]),
		).toEqual(["2026-12-06"]);
	});
});

describe("ranges", () => {
	it("presets end today", () => {
		expect(presetRange("6m", TODAY)).toEqual({ from: "2026-06-12", to: TODAY });
		expect(presetRange("2y", TODAY).from).toBe("2024-12-12");
		expect(presetRange("ytd", TODAY).from).toBe("2026-01-01");
		expect(presetRange("8w", TODAY).from).toBe("2026-10-18");
		expect(presetRange("7d", TODAY).from).toBe("2026-12-06");
		expect(presetRange("30d", TODAY).from).toBe("2026-11-13");
		expect(presetRange("month", TODAY).from).toBe("2026-12-01");
		expect(presetRange("all", TODAY, "2023-03-05").from).toBe("2023-03-05");
	});
	it("month math keeps the end of the month", () => {
		expect(presetRange("6m", "2026-08-31").from).toBe("2026-02-28");
	});
	it("parses the address bar safely", () => {
		const p = parseReportParams({}, TODAY);
		expect(p).toMatchObject({
			preset: "6m",
			group: "week",
			events: [],
			mode: "age",
			value: "total",
		});
		const c = parseReportParams(
			{
				range: "custom",
				from: "2026-12-01",
				to: "2025-01-01",
				group: "month",
				events: "a,b,<bad>",
			},
			TODAY,
		);
		expect(c).toMatchObject({
			from: "2025-01-01",
			to: "2026-12-01",
			events: ["a", "b"],
			value: "weekly",
		});
		expect(
			parseReportParams({ range: "custom", from: "nope" }, TODAY).preset,
		).toBe("6m");
		expect(parseReportParams({ range: "2y" }, TODAY).group).toBe("month");
		expect(parseReportParams({ events: "x" }, TODAY).mode).toBe("group");
		expect(parseReportParams({ events: "x", by: "age" }, TODAY).mode).toBe(
			"age",
		);
		expect(
			parseReportParams({ group: "month", value: "total" }, TODAY).value,
		).toBe("total");
		expect(
			parseReportParams({ group: "day", value: "weekly" }, TODAY).value,
		).toBe("total");
	});
	it("short ranges count by day; groups filter is read safely", () => {
		expect(parseReportParams({ range: "7d" }, TODAY).group).toBe("day");
		expect(parseReportParams({ range: "month" }, TODAY).group).toBe("day");
		expect(parseReportParams({}, TODAY).groups).toBeNull();
		expect(parseReportParams({ groups: "none" }, TODAY).groups).toEqual([]);
		expect(parseReportParams({ groups: "a,b" }, TODAY).groups).toEqual([
			"a",
			"b",
		]);
	});
	it("caps very long custom ranges", () => {
		const p = parseReportParams(
			{ range: "custom", from: "1990-01-01", to: "2026-01-01" },
			TODAY,
		);
		expect(p.from > "2015-01-01").toBe(true);
	});
});

const series = [
	{ key: "adults", label: "Adults", color: 1 },
	{ key: "kids", label: "Kids", color: 3 },
];

describe("buildReport", () => {
	const sessions: SessionCounts[] = [
		{ day: "2026-11-01", counts: { adults: 80, kids: 20 } },
		{ day: "2026-11-08", counts: { adults: 90, kids: 30 } },
		{ day: "2026-11-11", counts: { kids: 10 } }, // a Wednesday
		{ day: "2026-12-06", counts: { adults: 100 } },
		{ day: "2026-10-01", counts: { adults: 999 } }, // outside the range
	];
	it("totals by week with gaps", () => {
		const r = buildReport(sessions, series, {
			from: "2026-11-01",
			to: "2026-12-12",
			group: "week",
			value: "total",
		});
		expect(r.rows.map((x) => x.key)).toEqual([
			"2026-11-01",
			"2026-11-08",
			"2026-11-15",
			"2026-11-22",
			"2026-11-29",
			"2026-12-06",
		]);
		expect(r.rows[1]).toMatchObject({
			sessions: 2,
			total: 130,
			values: { adults: 90, kids: 40 },
		});
		expect(r.rows[2]).toMatchObject({ sessions: 0, total: 0 });
		expect(r.grandTotal).toBe(330);
		expect(r.weeklyAverage).toBe(110); // 330 over 3 weeks with counts
		expect(r.best).toEqual({ key: "2026-11-08", total: 130 });
		expect(r.sessions).toBe(4);
	});
	it("months show the weekly average", () => {
		const r = buildReport(sessions, series, {
			from: "2026-11-01",
			to: "2026-12-12",
			group: "month",
			value: "weekly",
		});
		const nov = r.rows[0];
		expect(nov).toMatchObject({
			key: "2026-11",
			weeks: 2,
			total: 115,
			values: { adults: 85, kids: 30 },
		});
		const tot = buildReport(sessions, series, {
			from: "2026-11-01",
			to: "2026-12-12",
			group: "month",
			value: "total",
		});
		expect(tot.rows[0].total).toBe(230);
	});
	it("trend compares halves", () => {
		const r = buildReport(
			[
				{ day: "2026-11-01", counts: { adults: 100 } },
				{ day: "2026-11-08", counts: { adults: 100 } },
				{ day: "2026-11-15", counts: { adults: 110 } },
				{ day: "2026-11-22", counts: { adults: 110 } },
			],
			series,
			{ from: "2026-11-01", to: "2026-11-28", group: "week", value: "total" },
		);
		expect(trend(r.rows)).toBe(10);
		expect(trend([])).toBeNull();
	});
	it("CSV rows match the table", () => {
		const r = buildReport(sessions, series, {
			from: "2026-11-01",
			to: "2026-11-14",
			group: "week",
			value: "total",
		});
		expect(reportCsvRows(r, series, "total")).toEqual([
			["Period", "Adults", "Kids", "Total", "Sessions"],
			["Week of Nov 1, 2026", "80", "20", "100", "1"],
			["Week of Nov 8, 2026", "90", "40", "130", "2"],
		]);
	});
});

describe("axisTicks", () => {
	it("makes round steps", () => {
		expect(axisTicks(143)).toEqual([0, 50, 100, 150]);
		expect(axisTicks(0)).toEqual([0, 5, 10]);
		expect(axisTicks(18)).toEqual([0, 5, 10, 15, 20]);
	});
});

describe("trend with weekly averages", () => {
	it("doesn't divide by weeks twice", () => {
		const s = [
			{ day: "2026-01-04", counts: { adults: 100 } },
			{ day: "2026-01-11", counts: { adults: 100 } },
			{ day: "2026-02-01", counts: { adults: 110 } },
			{ day: "2026-02-08", counts: { adults: 110 } },
		];
		const r = buildReport(s, series, {
			from: "2026-01-01",
			to: "2026-02-28",
			group: "month",
			value: "weekly",
		});
		expect(r.rows.map((x) => x.total)).toEqual([100, 110]);
		expect(trend(r.rows)).toBe(10);
	});
});
