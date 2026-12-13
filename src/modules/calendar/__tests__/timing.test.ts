import { describe, expect, it } from "vitest";
import {
	describeTiming,
	formToTiming,
	isTimingError,
	timingToForm,
} from "../timing";

const tz = "America/Chicago";
const base = {
	name: "x",
	calendarId: "c",
	location: undefined,
	description: undefined,
	repeat: "none" as const,
	days: [],
	ends: "until" as const,
	resourceIds: [],
	allowConflicts: false,
	hideFromPublic: false,
	featured: false,
};

describe("formToTiming", () => {
	it("timed event with an end", () => {
		const t = formToTiming(
			{
				...base,
				allDay: false,
				startDate: "2026-12-09",
				startTime: "19:00",
				endTime: "20:30",
			},
			tz,
		);
		expect(isTimingError(t)).toBe(false);
		if (isTimingError(t)) return;
		expect(t.startsAt.toISOString()).toBe("2026-12-10T01:00:00.000Z");
		expect(t.endsAt?.toISOString()).toBe("2026-12-10T02:30:00.000Z");
		expect(describeTiming(t, tz)).toBe("7:00 – 8:30 PM");
		expect(timingToForm(t, tz)).toEqual({
			allDay: false,
			startDate: "2026-12-09",
			startTime: "19:00",
			endDate: "2026-12-09",
			endTime: "20:30",
		});
	});

	it("all-day multi-day event round-trips", () => {
		const t = formToTiming(
			{ ...base, allDay: true, startDate: "2026-12-11", endDate: "2026-12-13" },
			tz,
		);
		if (isTimingError(t)) throw new Error("unexpected");
		expect(t.startsAt.toISOString()).toBe("2026-12-11T06:00:00.000Z");
		expect(t.endsAt?.toISOString()).toBe("2026-12-14T06:00:00.000Z");
		expect(timingToForm(t, tz)).toMatchObject({
			startDate: "2026-12-11",
			endDate: "2026-12-13",
		});
		expect(describeTiming(t, tz)).toBe("All day, Dec 11 – Dec 13");
	});

	it("rejects bad ranges", () => {
		const r1 = formToTiming(
			{
				...base,
				allDay: false,
				startDate: "2026-12-09",
				startTime: "19:00",
				endTime: "18:00",
			},
			tz,
		);
		expect(r1).toMatchObject({ field: "endTime" });
		const r2 = formToTiming(
			{ ...base, allDay: false, startDate: "2026-12-09" },
			tz,
		);
		expect(r2).toMatchObject({ field: "startTime" });
		const r3 = formToTiming(
			{ ...base, allDay: true, startDate: "2026-12-09", endDate: "2026-12-08" },
			tz,
		);
		expect(r3).toMatchObject({ field: "endDate" });
	});

	it("describes simple and cross-noon times", () => {
		const s = new Date("2026-12-09T17:00:00Z"); // 11 AM
		expect(
			describeTiming({ startsAt: s, endsAt: null, allDay: false }, tz),
		).toBe("11:00 AM");
		expect(
			describeTiming(
				{
					startsAt: s,
					endsAt: new Date("2026-12-09T19:00:00Z"),
					allDay: false,
				},
				tz,
			),
		).toBe("11:00 AM – 1:00 PM");
	});
});
