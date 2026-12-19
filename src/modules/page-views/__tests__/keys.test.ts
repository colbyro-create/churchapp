import { describe, expect, it } from "vitest";
import { dayKey, lastDays, sectionOf, viewKeyFor } from "../keys";

describe("viewKeyFor", () => {
	it("names members app pages", () => {
		expect(viewKeyFor("/my")).toBe("home");
		expect(viewKeyFor("/my/events?view=month")).toBe("events");
		expect(viewKeyFor("/my/events/abc123")).toBe("event:abc123");
		expect(viewKeyFor("/events/abc123")).toBe("event:abc123");
		expect(viewKeyFor("/my/media/series/romans")).toBe("sermon");
		expect(viewKeyFor("/sunday/plan_1")).toBe("sunday");
		expect(viewKeyFor("/my/media/xYz_12abcde")).toBe("sermon");
		expect(viewKeyFor("/my/groups/g1/chat")).toBe("group:g1");
		expect(viewKeyFor("/join/g1")).toBe("group:g1");
		expect(viewKeyFor("/my/serving/team")).toBe("serving");
		expect(viewKeyFor("/my/signups/r1/register")).toBe("signup:r1");
		expect(viewKeyFor("/signup/r1")).toBe("signup:r1");
		expect(viewKeyFor("/my/news")).toBe("news");
		expect(viewKeyFor("/my/news/christmas-eve")).toBe("news:christmas-eve");
		expect(viewKeyFor("/news/christmas-eve")).toBe("news:christmas-eve");
	});
	it("ignores leader pages and odd paths", () => {
		expect(viewKeyFor("/people")).toBeNull();
		expect(viewKeyFor("/my/events/a/b/c")).toBeNull();
		expect(viewKeyFor(`/my/events/${"x".repeat(80)}`)).toBeNull();
	});
});

describe("sections and days", () => {
	it("groups keys into sections", () => {
		expect(sectionOf("event:abc")).toBe("Events");
		expect(sectionOf("page:abc")).toBe("News & pages");
		expect(sectionOf("weird")).toBe("Other");
	});
	it("uses church time for the day", () => {
		// 2:00 AM UTC Dec 20 is still Dec 19 in Texas.
		expect(dayKey(new Date("2026-12-20T02:00:00Z"), "America/Chicago")).toBe(
			"2026-12-19",
		);
		const days = lastDays(
			new Date("2026-12-19T18:00:00Z"),
			7,
			"America/Chicago",
		);
		expect(days).toHaveLength(7);
		expect(days.at(-1)).toBe("2026-12-19");
		expect(days[0]).toBe("2026-12-13");
	});
});
