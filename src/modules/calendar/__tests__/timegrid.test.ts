import { describe, expect, it } from "vitest";
import { startOfDay } from "../grid";
import {
	hhmm,
	isAllDayRow,
	layoutTimed,
	snap,
	weekOf,
	weekTitle,
} from "../timegrid";

const tz = "America/Chicago";
const ev = (name: string, start: string, end: string | null) => ({
	name,
	allDay: false,
	startsAt: new Date(start),
	endsAt: end ? new Date(end) : null,
});

describe("layoutTimed", () => {
	const days = weekOf("2027-01-06");

	it("places by minutes and splits overlaps into lanes", () => {
		const placed = layoutTimed(
			[
				ev("a", "2027-01-06T15:00:00Z", "2027-01-06T16:00:00Z"), // 9–10
				ev("b", "2027-01-06T15:30:00Z", "2027-01-06T16:30:00Z"), // 9:30–10:30
				ev("c", "2027-01-06T17:00:00Z", null), // 11, no end → 1 hour
				ev("d", "2027-01-07T15:00:00Z", "2027-01-07T15:10:00Z"), // short → 30 min
			],
			days,
			tz,
		);
		const by = Object.fromEntries(placed.map((p) => [p.event.name, p]));
		expect(by.a).toMatchObject({
			day: 3,
			startMin: 540,
			endMin: 600,
			lane: 0,
			lanes: 2,
		});
		expect(by.b).toMatchObject({ lane: 1, lanes: 2 });
		expect(by.c).toMatchObject({
			startMin: 660,
			endMin: 720,
			lane: 0,
			lanes: 1,
		});
		expect(by.d).toMatchObject({ day: 4, endMin: 570 });
	});

	it("multi-day and all-day go in the top row", () => {
		expect(
			isAllDayRow(
				{
					allDay: true,
					startsAt: startOfDay("2027-01-06", tz),
					endsAt: startOfDay("2027-01-07", tz),
				},
				tz,
			),
		).toBe(true);
		expect(
			isAllDayRow(ev("x", "2027-01-07T03:00:00Z", "2027-01-08T03:00:00Z"), tz),
		).toBe(true);
		expect(
			layoutTimed(
				[ev("x", "2027-01-07T03:00:00Z", "2027-01-08T03:00:00Z")],
				days,
				tz,
			),
		).toHaveLength(0);
	});

	it("helpers", () => {
		expect(weekOf("2027-01-06")[0]).toBe("2027-01-03");
		expect(snap(547)).toBe(540);
		expect(snap(1439)).toBe(1425);
		expect(hhmm(570)).toBe("09:30");
		expect(weekTitle(weekOf("2027-01-06"))).toBe("Jan 3 – 9, 2027");
		expect(weekTitle(weekOf("2027-01-28"))).toBe("Jan 24 – 30, 2027");
		expect(weekTitle(weekOf("2027-02-01"))).toBe("Jan 31 – Feb 6, 2027");
		expect(weekTitle(weekOf("2027-01-01"))).toBe("Dec 27, 2026 – Jan 2, 2027");
	});
});
