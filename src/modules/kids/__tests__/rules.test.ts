import { describe, expect, it } from "vitest";
import {
	addWeeks,
	checkKidsFile,
	cleanLink,
	isKeyForWeek,
	isThisWeek,
	kidsKey,
	paragraphs,
	sundayOf,
	todayIn,
	weekRangeLabel,
	weekStatus,
	youTubeId,
} from "../rules";

describe("kids weeks", () => {
	it("moves any day to its Sunday", () => {
		expect(sundayOf("2026-12-27")).toBe("2026-12-27"); // Sunday
		expect(sundayOf("2027-01-02")).toBe("2026-12-27"); // Saturday
		expect(sundayOf("2026-12-30")).toBe("2026-12-27");
		expect(sundayOf("2026-02-30")).toBeNull();
		expect(sundayOf("nope")).toBeNull();
	});

	it("labels the week Sunday to Saturday", () => {
		expect(weekRangeLabel("2026-12-27", 2026)).toBe("Dec 27 – Jan 2, 2027");
		expect(weekRangeLabel("2027-01-03", 2027)).toBe("Jan 3 – Jan 9");
		expect(addWeeks("2026-12-27", 1)).toBe("2027-01-03");
	});

	it("only Ready weeks whose Sunday has come show to parents", () => {
		expect(weekStatus(false, "2026-12-27", "2026-12-28")).toBe("draft");
		expect(weekStatus(true, "2027-01-03", "2026-12-28")).toBe("scheduled");
		expect(weekStatus(true, "2026-12-27", "2026-12-27")).toBe("showing");
		expect(isThisWeek("2026-12-27", "2027-01-02")).toBe(true);
		expect(isThisWeek("2026-12-27", "2027-01-03")).toBe(false);
	});

	it("uses the church's date, not the server's", () => {
		// 3am UTC Monday is still Sunday evening in Texas.
		const now = new Date("2026-12-28T03:00:00Z");
		expect(todayIn("America/Chicago", now)).toBe("2026-12-27");
	});
});

describe("kids files and links", () => {
	it("allows lesson files and short videos only", () => {
		expect(checkKidsFile("Parent page.pdf", 1000)).toMatchObject({
			ok: true,
			contentType: "application/pdf",
		});
		expect(checkKidsFile("story.MP4", 5_000_000)).toMatchObject({ ok: true });
		expect(checkKidsFile("run.exe", 10).ok).toBe(false);
		expect(checkKidsFile("big.mp4", 200 * 1024 * 1024).ok).toBe(false);
		expect(checkKidsFile("empty.pdf", 0).ok).toBe(false);
	});

	it("keys stay inside their own week", () => {
		const key = kidsKey("w1", "abc-123", "pdf");
		expect(isKeyForWeek(key, "w1")).toBe(true);
		expect(isKeyForWeek(key, "w2")).toBe(false);
		expect(isKeyForWeek("kids/w1/../x.pdf", "w1")).toBe(false);
	});

	it("finds YouTube videos and keeps only web links", () => {
		expect(youTubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
		expect(youTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3")).toBe(
			"dQw4w9WgXcQ",
		);
		expect(youTubeId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe(
			"dQw4w9WgXcQ",
		);
		expect(youTubeId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
		expect(cleanLink("javascript:alert(1)")).toBeNull();
		expect(cleanLink(" https://example.com/a ")).toBe("https://example.com/a");
	});

	it("splits notes on blank lines", () => {
		expect(paragraphs("One\nline two\n\n\nThree")).toEqual([
			"One\nline two",
			"Three",
		]);
	});
});
