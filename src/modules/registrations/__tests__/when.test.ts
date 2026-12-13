import { describe, expect, it } from "vitest";
import { parseWhen, whenFields } from "../when";

const TZ = "America/Chicago";

describe("parseWhen (docs/07 § 79)", () => {
	it("no date is fine", () => {
		expect(parseWhen({}, TZ)).toEqual({
			ok: true,
			when: { startsAt: null, endsAt: null, allDay: false },
		});
	});

	it("a time without a day is not", () => {
		const r = parseWhen({ startTime: "09:00" }, TZ);
		expect(r.ok).toBe(false);
	});

	it("day only = all day, ends midnight after the last day", () => {
		const r = parseWhen({ startDate: "2027-06-14", endDate: "2027-06-18" }, TZ);
		if (!r.ok) throw new Error("expected ok");
		expect(r.when.allDay).toBe(true);
		expect(r.when.startsAt?.toISOString()).toBe("2027-06-14T05:00:00.000Z");
		expect(r.when.endsAt?.toISOString()).toBe("2027-06-19T05:00:00.000Z");
		expect(whenFields(r.when, TZ)).toEqual({
			startDate: "2027-06-14",
			startTime: "",
			endDate: "2027-06-18",
			endTime: "",
		});
	});

	it("times in church time, same day", () => {
		const r = parseWhen(
			{ startDate: "2027-01-16", startTime: "09:00", endTime: "10:30" },
			TZ,
		);
		if (!r.ok) throw new Error("expected ok");
		expect(r.when.startsAt?.toISOString()).toBe("2027-01-16T15:00:00.000Z");
		expect(r.when.endsAt?.toISOString()).toBe("2027-01-16T16:30:00.000Z");
		expect(whenFields(r.when, TZ)).toEqual({
			startDate: "2027-01-16",
			startTime: "09:00",
			endDate: "",
			endTime: "10:30",
		});
	});

	it("must end after it starts; last day not before first", () => {
		expect(
			parseWhen(
				{ startDate: "2027-01-16", startTime: "09:00", endTime: "08:00" },
				TZ,
			).ok,
		).toBe(false);
		expect(
			parseWhen({ startDate: "2027-01-16", endDate: "2027-01-15" }, TZ).ok,
		).toBe(false);
	});
});
