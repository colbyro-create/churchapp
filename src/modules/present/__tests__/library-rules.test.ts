import { describe, expect, it } from "vitest";
import {
	activeAnnouncements,
	churchToday,
	clockText,
	maxUploadBytes,
	moveInOrder,
	playStyle,
} from "../library-rules";

describe("library rules", () => {
	it("backdrops loop silently, other media play once with sound", () => {
		expect(playStyle("backdrops")).toEqual({ sound: false, end: "loop" });
		expect(playStyle(null)).toEqual({ sound: false, end: "loop" });
		expect(playStyle("videos")).toEqual({ sound: true, end: "logo" });
	});
	it("upload limit defaults to 50 MB and can be raised", () => {
		expect(maxUploadBytes(undefined)).toBe(50 * 1024 * 1024);
		expect(maxUploadBytes("500")).toBe(500 * 1024 * 1024);
		expect(maxUploadBytes("nope")).toBe(50 * 1024 * 1024);
		expect(maxUploadBytes("99999")).toBe(2000 * 1024 * 1024);
	});
	it("announcements drop off after their last day (church time)", () => {
		const rows = [
			{ id: "b", sortOrder: 2, showUntil: null },
			{ id: "a", sortOrder: 1, showUntil: new Date("2026-12-27T00:00:00Z") },
			{ id: "old", sortOrder: 0, showUntil: new Date("2026-12-20T00:00:00Z") },
		];
		expect(activeAnnouncements(rows, "2026-12-27").map((r) => r.id)).toEqual([
			"a",
			"b",
		]);
		expect(activeAnnouncements(rows, "2026-12-28").map((r) => r.id)).toEqual([
			"b",
		]);
		// 11 pm Saturday in Texas is already Sunday in UTC.
		expect(
			churchToday(new Date("2026-12-27T05:00:00Z"), "America/Chicago"),
		).toBe("2026-12-26");
	});
	it("moves items in a list", () => {
		expect(moveInOrder(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
		expect(moveInOrder(["a", "b"], "a", -1)).toEqual(["a", "b"]);
	});
	it("formats time left", () => {
		expect(clockText(65)).toBe("1:05");
		expect(clockText(3725)).toBe("1:02:05");
		expect(clockText(Number.NaN)).toBe("0:00");
	});
});
