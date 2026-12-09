import { describe, expect, it } from "vitest";
import { isPlanError, planOccurrences } from "../occurrences";
import { eventFormSchema } from "../schema";

const tz = "America/Chicago";
const base = eventFormSchema.parse({
	name: "Sunday Service",
	calendarId: "c",
	allDay: false,
	startDate: "2027-03-07",
	startTime: "10:00",
	endTime: "11:30",
});

describe("planOccurrences", () => {
	it("a single event", () => {
		const p = planOccurrences(base, tz);
		expect(!isPlanError(p) && p.timings.length).toBe(1);
		expect(!isPlanError(p) && p.rule).toBeNull();
	});

	it("weekly keeps 10 AM local across the daylight-saving change", () => {
		const p = planOccurrences(
			{ ...base, repeat: "weekly", ends: "count", count: 3 },
			tz,
		);
		if (isPlanError(p)) throw new Error(p.message);
		expect(p.rule).toBe("FREQ=WEEKLY;BYDAY=SU;COUNT=3");
		// Mar 7 is CST (UTC-6); Mar 14 and 21 are CDT (UTC-5).
		expect(p.timings.map((t) => t.startsAt.toISOString())).toEqual([
			"2027-03-07T16:00:00.000Z",
			"2027-03-14T15:00:00.000Z",
			"2027-03-21T15:00:00.000Z",
		]);
		expect(p.timings[1].endsAt?.toISOString()).toBe("2027-03-14T16:30:00.000Z");
	});

	it("multi-day all-day repeats keep their length", () => {
		const p = planOccurrences(
			{
				...base,
				allDay: true,
				startDate: "2027-01-08",
				endDate: "2027-01-09",
				repeat: "monthly_day",
				ends: "count",
				count: 2,
			},
			tz,
		);
		if (isPlanError(p)) throw new Error(p.message);
		expect(p.timings[1].startsAt.toISOString()).toBe(
			"2027-02-08T06:00:00.000Z",
		);
		expect(p.timings[1].endsAt?.toISOString()).toBe("2027-02-10T06:00:00.000Z");
	});

	it("explains bad repeat choices", () => {
		expect(
			planOccurrences(
				{ ...base, repeat: "weekly", ends: "until", until: "2027-01-01" },
				tz,
			),
		).toMatchObject({
			field: "until",
		});
		expect(
			planOccurrences(
				{ ...base, repeat: "custom", days: [], ends: "count", count: 2 },
				tz,
			),
		).toMatchObject({
			field: "days",
		});
	});
});
