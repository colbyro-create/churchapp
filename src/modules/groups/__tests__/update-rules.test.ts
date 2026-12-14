import { describe, expect, it } from "vitest";
import {
	activeUpdate,
	addDaysKey,
	defaultUpdateUntil,
	timeAgo,
	untilAllowed,
	updateChatText,
	weekdayOf,
} from "../update-rules";

describe("group update rules (docs/07 § 89)", () => {
	it("adds days across month and year ends", () => {
		expect(addDaysKey("2026-12-30", 3)).toBe("2027-01-02");
		expect(weekdayOf("2026-12-13")).toBe(0); // a Sunday
	});

	it("suggests the next meeting day (today counts), else a week", () => {
		// Thursday Dec 10, 2026.
		expect(defaultUpdateUntil("2026-12-10", 4)).toBe("2026-12-10");
		expect(defaultUpdateUntil("2026-12-10", 2)).toBe("2026-12-15");
		expect(defaultUpdateUntil("2026-12-10", 0)).toBe("2026-12-13");
		expect(defaultUpdateUntil("2026-12-10", null)).toBe("2026-12-17");
	});

	it("allows a last day from today up to 60 days ahead", () => {
		expect(untilAllowed("2026-12-10", "2026-12-10")).toBe(true);
		expect(untilAllowed("2027-02-08", "2026-12-10")).toBe(true);
		expect(untilAllowed("2027-02-09", "2026-12-10")).toBe(false);
		expect(untilAllowed("2026-12-09", "2026-12-10")).toBe(false);
		expect(untilAllowed("next week", "2026-12-10")).toBe(false);
	});

	it("shows an update through its last day, then hides it", () => {
		const g = {
			updateText: "No group Tuesday",
			updatePostedAt: new Date("2026-12-10T15:00:00Z"),
			updateUntil: new Date("2026-12-15T00:00:00Z"),
			byName: "Pat",
		};
		expect(activeUpdate(g, "2026-12-15")).toMatchObject({
			text: "No group Tuesday",
			until: "2026-12-15",
			byName: "Pat",
		});
		expect(activeUpdate(g, "2026-12-16")).toBeNull();
		expect(activeUpdate({ ...g, updateText: null }, "2026-12-10")).toBeNull();
	});

	it("words the chat message and the time", () => {
		expect(updateChatText("No group")).toBe("📌 Update: No group");
		const now = new Date("2026-12-10T12:00:00Z");
		const ago = (ms: number) => timeAgo(new Date(now.getTime() - ms), now);
		expect(ago(10_000)).toBe("just now");
		expect(ago(5 * 60_000)).toBe("5 min ago");
		expect(ago(3 * 3600_000)).toBe("3 h ago");
		expect(ago(30 * 3600_000)).toBe("yesterday");
		expect(ago(3 * 86400_000)).toBe("3 days ago");
	});
});
