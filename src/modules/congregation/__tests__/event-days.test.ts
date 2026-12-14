import { describe, expect, it } from "vitest";
import { daysBetween, groupByDay, monthsBetween } from "../event-days";

const TZ = "America/Chicago";

describe("event days (§ 87)", () => {
	it("puts a multi-day event on each day it covers, inside the range", () => {
		const retreat = {
			id: "r",
			startsAt: new Date("2027-02-05T23:00:00Z"), // Feb 5, 5 PM
			endsAt: new Date("2027-02-07T18:00:00Z"),
			allDay: false,
		};
		const out = groupByDay([retreat], TZ, "2027-02-06", "2027-03-01");
		expect(Object.keys(out)).toEqual(["2027-02-06", "2027-02-07"]);
	});

	it("uses the church's day, not UTC", () => {
		const late = {
			startsAt: new Date("2026-12-16T03:00:00Z"), // Dec 15, 9 PM CST
			endsAt: null,
			allDay: false,
		};
		expect(
			Object.keys(groupByDay([late], TZ, "2026-12-01", "2026-12-31")),
		).toEqual(["2026-12-15"]);
	});

	it("lists months across a year end", () => {
		expect(monthsBetween("2026-12-14", "2027-03-13")).toEqual([
			"2026-12",
			"2027-01",
			"2027-02",
			"2027-03",
		]);
	});

	it("lists days inclusive", () => {
		expect(daysBetween("2026-12-30", "2027-01-02")).toEqual([
			"2026-12-30",
			"2026-12-31",
			"2027-01-01",
			"2027-01-02",
		]);
	});
});
