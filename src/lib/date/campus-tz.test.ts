// Timezone conversion tests. Chicago observes CDT (UTC-5) from roughly
// mid-March to early November and CST (UTC-6) otherwise. Spring-forward
// for 2026 is 2026-03-08 02:00, fall-back is 2026-11-01 02:00 — those
// are the DST edges to cover.

import { describe, expect, it } from "vitest";
import { formatInCampusTz, fromCampusLocal } from "./campus-tz";

const CHI = "America/Chicago";
const LA = "America/Los_Angeles";

describe("fromCampusLocal", () => {
	it("converts a CDT (summer) local time to UTC", () => {
		// Apr 26 2026 10:00 AM Chicago is CDT (UTC-5) → 15:00 UTC.
		expect(fromCampusLocal("2026-04-26T10:00", CHI).toISOString()).toBe(
			"2026-04-26T15:00:00.000Z",
		);
	});

	it("converts a CST (winter) local time to UTC", () => {
		// Jan 15 2026 10:00 AM Chicago is CST (UTC-6) → 16:00 UTC.
		expect(fromCampusLocal("2026-01-15T10:00", CHI).toISOString()).toBe(
			"2026-01-15T16:00:00.000Z",
		);
	});

	it("handles the spring-forward day (DST begins 2026-03-08 02:00)", () => {
		// 10:00 AM on spring-forward Sunday is AFTER the jump → CDT → UTC-5.
		expect(fromCampusLocal("2026-03-08T10:00", CHI).toISOString()).toBe(
			"2026-03-08T15:00:00.000Z",
		);
	});

	it("handles the fall-back day (DST ends 2026-11-01 02:00)", () => {
		// 10:00 AM on fall-back Sunday is AFTER the repeat → CST → UTC-6.
		expect(fromCampusLocal("2026-11-01T10:00", CHI).toISOString()).toBe(
			"2026-11-01T16:00:00.000Z",
		);
	});
});

describe("formatInCampusTz", () => {
	// Use the same reference instant for each style test.
	// 15:00 UTC on 2026-04-26 = 10:00 AM Chicago (CDT, UTC-5).
	const utc = new Date("2026-04-26T15:00:00.000Z");

	it("datetime style", () => {
		expect(formatInCampusTz(utc, CHI, "datetime")).toBe(
			"Apr 26, 2026, 10:00 AM",
		);
	});

	it("date style", () => {
		expect(formatInCampusTz(utc, CHI, "date")).toBe("Apr 26, 2026");
	});

	it("time style", () => {
		expect(formatInCampusTz(utc, CHI, "time")).toBe("10:00 AM");
	});

	it("inputDatetimeLocal round-trips with fromCampusLocal", () => {
		const input = formatInCampusTz(utc, CHI, "inputDatetimeLocal");
		expect(input).toBe("2026-04-26T10:00");
		expect(fromCampusLocal(input, CHI).toISOString()).toBe(utc.toISOString());
	});

	it("renders the same instant differently in different timezones", () => {
		// 15:00 UTC = 10:00 AM Chicago, 8:00 AM Los Angeles (both DST).
		expect(formatInCampusTz(utc, CHI, "time")).toBe("10:00 AM");
		expect(formatInCampusTz(utc, LA, "time")).toBe("8:00 AM");
	});

	it("reflects DST correctly — CST winter time", () => {
		// Jan 15 16:00 UTC = 10:00 AM Chicago (CST).
		const winter = new Date("2026-01-15T16:00:00.000Z");
		expect(formatInCampusTz(winter, CHI, "time")).toBe("10:00 AM");
	});
});
