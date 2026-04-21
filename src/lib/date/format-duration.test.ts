import { describe, expect, it } from "vitest";
import { formatDuration, sumDurations } from "./format-duration";

describe("formatDuration", () => {
	it("handles zero and negative", () => {
		expect(formatDuration(0)).toBe("0s");
		expect(formatDuration(-5)).toBe("0s");
	});

	it("sub-minute shows seconds", () => {
		expect(formatDuration(1)).toBe("1s");
		expect(formatDuration(42)).toBe("42s");
		expect(formatDuration(59)).toBe("59s");
	});

	it("exactly one minute rolls over", () => {
		expect(formatDuration(60)).toBe("1m");
	});

	it("sub-hour shows minutes (drops leftover seconds)", () => {
		expect(formatDuration(240)).toBe("4m");
		expect(formatDuration(245)).toBe("4m");
		expect(formatDuration(60 * 59 + 59)).toBe("59m");
	});

	it("exactly one hour rolls over", () => {
		expect(formatDuration(3600)).toBe("1h 0m");
	});

	it("formats hours + minutes", () => {
		expect(formatDuration(3600 + 300)).toBe("1h 5m");
		expect(formatDuration(2 * 3600 + 15 * 60)).toBe("2h 15m");
	});
});

describe("sumDurations", () => {
	it("sums across items, ignoring nulls", () => {
		expect(
			sumDurations([
				{ durationSeconds: 120 },
				{ durationSeconds: null },
				{ durationSeconds: 60 },
			]),
		).toBe(180);
	});

	it("zero for empty input", () => {
		expect(sumDurations([])).toBe(0);
	});

	it("zero when everything is null", () => {
		expect(
			sumDurations([{ durationSeconds: null }, { durationSeconds: null }]),
		).toBe(0);
	});
});
