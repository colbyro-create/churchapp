import { describe, expect, it } from "vitest";
import { contrast, DEEP, inkOn, WHITE } from "../colors";
import { monthGrid, startOfDay } from "../grid";
import { hiddenPerDay, layoutWeek } from "../layout";

const tz = "America/Chicago";
const allDay = (name: string, a: string, b: string) => ({
	name,
	allDay: true,
	startsAt: startOfDay(a, tz),
	endsAt: startOfDay(b, tz),
});
const timed = (name: string, iso: string) => ({
	name,
	allDay: false,
	startsAt: new Date(iso),
	endsAt: null,
});

describe("layoutWeek", () => {
	const weeks = monthGrid(2027, 1); // first week: Dec 27 – Jan 2
	const fast = allDay("Fasting", "2027-01-03", "2027-01-25"); // Jan 3–24
	const breakfast = timed("Breakfast", "2027-01-16T15:00:00Z"); // Sat 9 AM

	it("spans a 3-week event across rows with continuation flags", () => {
		const w2 = layoutWeek(weeks[1], [fast, breakfast], tz);
		expect(w2.segments[0]).toMatchObject({
			col: 0,
			span: 7,
			lane: 0,
			fromBefore: false,
			intoAfter: true,
			filled: true,
		});
		const w3 = layoutWeek(weeks[2], [fast, breakfast], tz);
		expect(
			w3.segments.map((s) => [s.event.name, s.col, s.span, s.lane]),
		).toEqual([
			["Fasting", 0, 7, 0],
			["Breakfast", 6, 1, 1],
		]);
		const w4 = layoutWeek(weeks[4], [fast], tz); // Jan 24–30
		expect(w4.segments[0]).toMatchObject({
			col: 0,
			span: 1,
			fromBefore: true,
			intoAfter: false,
		});
		expect(layoutWeek(weeks[0], [fast], tz).segments).toHaveLength(0);
	});

	it("stacks same-day events and counts the overflow", () => {
		const day = ["a", "b", "c", "d"].map((n, i) =>
			timed(n, `2027-01-06T1${i}:00:00Z`),
		);
		const { segments, lanes } = layoutWeek(weeks[1], day, tz);
		expect(lanes).toBe(4);
		expect(hiddenPerDay(segments, 3)).toEqual([0, 0, 0, 1, 0, 0, 0]);
		expect(segments.every((s) => !s.filled)).toBe(true);
	});
});

describe("inkOn", () => {
	it("picks readable text for brand colors", () => {
		expect(inkOn("#F5B841")).toBe(DEEP);
		expect(inkOn("#0B2E36")).toBe(WHITE);
		expect(inkOn("#111111")).toBe(WHITE);
		for (const hex of ["#0197B2", "#F26B4F", "#016E82", "#6E9F6B", "#8A5A9E"]) {
			expect(contrast(hex, inkOn(hex))).toBeGreaterThanOrEqual(3);
		}
	});
});
