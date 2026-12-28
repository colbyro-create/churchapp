// Facebook calendar graphic layout (docs/07 § 136).
import { describe, expect, it } from "vitest";
import { isShareFormat, SHARE_FORMATS } from "../share/church";
import {
	chipLines,
	clampName,
	compactTime,
	type PlanDims,
	planShareMonth,
	tint,
} from "../share/month-plan";

const TZ = "America/Chicago";
const dims: PlanDims = {
	colW: 984 / 7,
	rowH: 155,
	numH: 35,
	barH: 24,
	gap: 4,
	chipFont: 14,
	chipLineH: 15,
	timeH: 13,
	chipPad: 2,
	moreH: 18,
	maxBarLanes: 3,
};
// 10:00 church time in January = 16:00 UTC.
const at = (d: string, h: number, min = 0) =>
	new Date(
		Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8), h + 6, min),
	);
const ev = (name: string, d: string, h: number, extra = {}) => ({
	name,
	color: "#0197B2",
	allDay: false,
	startsAt: at(d, h),
	endsAt: at(d, h + 1),
	...extra,
});

describe("share formats", () => {
	it("only the Facebook post size is left", () => {
		expect(Object.keys(SHARE_FORMATS)).toEqual(["post"]);
		expect(SHARE_FORMATS.post).toMatchObject({ width: 1080, height: 1350 });
		expect(isShareFormat("post")).toBe(true);
		expect(isShareFormat("story")).toBe(false);
		expect(isShareFormat("slide")).toBe(false);
	});
});

describe("planShareMonth", () => {
	it("puts every event in its day, weekly ones included", () => {
		const weeks = planShareMonth(
			2027,
			1,
			[
				ev("Sunday Service", "2027-01-10", 10),
				ev("Sunday Service", "2027-01-17", 10),
				ev("Youth Night", "2027-01-13", 19),
			],
			TZ,
			dims,
		);
		const day = (ymd: string) =>
			weeks.flatMap((w) => w.days).find((d) => d.ymd === ymd);
		expect(day("2027-01-10")?.chips.map((c) => c.name)).toEqual([
			"Sunday Service",
		]);
		expect(day("2027-01-17")?.chips[0].time).toBe("10am");
		expect(day("2027-01-13")?.chips[0].time).toBe("7pm");
		expect(weeks.flatMap((w) => w.days).reduce((n, d) => n + d.more, 0)).toBe(
			0,
		);
	});

	it("multi-day events are bars across the week, split at week ends", () => {
		const weeks = planShareMonth(
			2027,
			1,
			[
				{
					name: "Retreat",
					color: "#F26B4F",
					allDay: true,
					startsAt: at("2027-01-29", 0),
					endsAt: at("2027-02-01", 0),
				},
			],
			TZ,
			dims,
		);
		const bars = weeks.flatMap((w) => w.bars);
		expect(bars).toHaveLength(2);
		expect(bars[0]).toMatchObject({ col: 5, span: 2, intoAfter: true });
		expect(bars[1]).toMatchObject({ col: 0, span: 1, fromBefore: true });
	});

	it("a too-full day says how many more", () => {
		const many = Array.from({ length: 8 }, (_, i) =>
			ev(`Meeting ${i + 1}`, "2027-01-14", 8 + i),
		);
		const weeks = planShareMonth(2027, 1, many, TZ, dims);
		const d = weeks.flatMap((w) => w.days).find((x) => x.ymd === "2027-01-14");
		expect(d?.chips.length).toBeGreaterThan(0);
		expect((d?.chips.length ?? 0) + (d?.more ?? 0)).toBe(8);
		const used =
			(d?.chips ?? []).reduce((n, c) => n + c.height + dims.gap, 0) +
			dims.moreH;
		expect(used).toBeLessThanOrEqual(dims.rowH - dims.numH);
	});

	it("days outside the month stay empty", () => {
		const weeks = planShareMonth(2027, 1, [ev("X", "2026-12-31", 9)], TZ, dims);
		expect(weeks[0].days[4]).toMatchObject({ inMonth: false, chips: [] });
	});
});

describe("text helpers", () => {
	it("wraps long names and cuts very long ones with …", () => {
		expect(chipLines("Sunday Service", dims)).toBe(1);
		expect(chipLines("Men's Bible Study", dims)).toBe(2);
		const long = clampName(
			"Annual Congregational Meeting and Potluck Lunch Celebration",
			dims,
		);
		expect(long.endsWith("…")).toBe(true);
		expect(chipLines(long, dims, 3)).toBeLessThanOrEqual(2);
	});

	it("short times and soft tints", () => {
		expect(compactTime(at("2027-01-05", 6, 30), TZ)).toBe("6:30am");
		expect(compactTime(at("2027-01-05", 19), TZ)).toBe("7pm");
		expect(tint("#000000", 0.5)).toBe("#808080");
		expect(tint("#0197B2", 0)).toBe("#ffffff");
	});
});
