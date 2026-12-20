import { describe, expect, it } from "vitest";
import {
	addMinutes,
	copyItems,
	formatLength,
	itemStarts,
	localStart,
	moveInOrder,
	neededFor,
	needLabel,
	openCount,
	parseLength,
	planDates,
	totalLength,
} from "../plan-rules";

describe("plan rules (docs/07 § 59)", () => {
	it("reads lengths typed the way people type them", () => {
		expect(parseLength("5:00")).toBe(300);
		expect(parseLength("5")).toBe(300);
		expect(parseLength(" 0:45 ")).toBe(45);
		expect(parseLength("1:02:03")).toBe(3723);
		expect(parseLength("")).toBeNull();
		expect(parseLength(null)).toBeNull();
		expect(parseLength("5:75")).toBeUndefined();
		expect(parseLength("five")).toBeUndefined();
		expect(parseLength("25:00:00")).toBeUndefined();
	});

	it("shows lengths as m:ss or h:mm:ss", () => {
		expect(formatLength(300)).toBe("5:00");
		expect(formatLength(45)).toBe("0:45");
		expect(formatLength(3723)).toBe("1:02:03");
		expect(formatLength(null)).toBe("");
	});

	it("totals the order without counting headers", () => {
		const items = [
			{ itemType: "header", durationSeconds: 999 },
			{ itemType: "media", durationSeconds: 300 },
			{ itemType: "segment", durationSeconds: null },
			{ itemType: "song", durationSeconds: 240 },
		];
		expect(totalLength(items)).toBe(540);
	});

	it("works out when each item starts", () => {
		const start = new Date("2026-12-13T16:00:00Z");
		const at = itemStarts(
			[
				{ itemType: "header", durationSeconds: null },
				{ itemType: "media", durationSeconds: 300 },
				{ itemType: "song", durationSeconds: 120 },
				{ itemType: "header", durationSeconds: 60 },
				{ itemType: "segment", durationSeconds: 60 },
			],
			start,
		).map((d) => (d.getTime() - start.getTime()) / 1000);
		expect(at).toEqual([0, 0, 300, 420, 420]);
	});

	it("a position needs 1 unless the plan says otherwise", () => {
		const needs = new Map([
			["a", 8],
			["b", 0],
		]);
		expect(neededFor(needs, "a")).toBe(8);
		expect(neededFor(needs, "b")).toBe(0);
		expect(neededFor(needs, "c")).toBe(1);
	});

	it("declined people don't fill a spot", () => {
		expect(openCount(3, ["confirmed", "declined", "unconfirmed"])).toBe(1);
		expect(openCount(1, ["confirmed", "confirmed"])).toBe(0);
		expect(openCount(0, [])).toBe(0);
		expect(needLabel(8, 0)).toBe("8 needed");
		expect(needLabel(3, 2)).toBe("2 of 3");
		expect(needLabel(2, 2)).toBe("Full");
		expect(needLabel(1, 2)).toBe("2 of 1 (extra)");
	});

	it("builds start and end times for a new plan", () => {
		expect(localStart("2026-12-13", "10:00")).toBe("2026-12-13T10:00");
		expect(localStart("2026-12-13", null)).toBe("2026-12-13T10:00");
		expect(addMinutes("10:00", 75)).toBe("11:15");
		expect(addMinutes("23:30", 45)).toBeNull();
	});

	it("copies template items in order, numbered from 1", () => {
		const copied = copyItems([
			{
				orderIndex: 7,
				itemType: "song",
				title: "B",
				notes: null,
				durationSeconds: 240,
			},
			{
				orderIndex: 2,
				itemType: "header",
				title: "A",
				notes: "x",
				durationSeconds: null,
			},
		]);
		expect(copied.map((i) => [i.orderIndex, i.title])).toEqual([
			[1, "A"],
			[2, "B"],
		]);
	});
});

describe("planDates (docs/07 § 81)", () => {
	it("steps weekly across a new year", () => {
		expect(planDates("2026-12-27", 3, 1)).toEqual([
			"2026-12-27",
			"2027-01-03",
			"2027-01-10",
		]);
	});
	it("every two weeks, and clamps the count", () => {
		expect(planDates("2027-03-07", 2, 2)).toEqual(["2027-03-07", "2027-03-21"]);
		expect(planDates("2027-01-03", 500, 1)).toHaveLength(52);
		expect(planDates("2027-01-03", 0, 1)).toEqual(["2027-01-03"]);
	});
	it("crosses daylight saving without drifting", () => {
		expect(planDates("2027-03-07", 2, 1)).toEqual(["2027-03-07", "2027-03-14"]);
	});
	it("rejects a bad date", () => {
		expect(planDates("soon", 3, 1)).toEqual([]);
	});
});

describe("moveInOrder (drag, docs/07 § 113)", () => {
	const ids = ["a", "b", "c", "d"];
	it("moves to the top, middle and end", () => {
		expect(moveInOrder(ids, "d", 0)).toEqual(["d", "a", "b", "c"]);
		expect(moveInOrder(ids, "a", 2)).toEqual(["b", "c", "a", "d"]);
		expect(moveInOrder(ids, "b", 99)).toEqual(["a", "c", "d", "b"]);
	});
	it("ignores an unknown id", () => {
		expect(moveInOrder(ids, "z", 0)).toEqual(ids);
	});
});
