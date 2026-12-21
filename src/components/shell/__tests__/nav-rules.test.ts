import { describe, expect, it } from "vitest";
import {
	badgeLabel,
	badgeNote,
	parsePhoneBar,
	phoneBarKeys,
	toggleBarKey,
} from "../nav-rules";

const ALL = [
	"calendar",
	"people",
	"services",
	"groups",
	"check-ins",
	"registrations",
	"news",
	"account",
];

describe("phoneBarKeys", () => {
	it("defaults to the first three sections", () => {
		expect(phoneBarKeys(ALL, null)).toEqual(["calendar", "people", "services"]);
	});
	it("keeps the person's choice and order", () => {
		expect(phoneBarKeys(ALL, ["check-ins", "calendar", "groups"])).toEqual([
			"check-ins",
			"calendar",
			"groups",
		]);
	});
	it("drops sections the person can no longer open and tops up", () => {
		expect(phoneBarKeys(["services", "registrations"], ["people"])).toEqual([
			"services",
			"registrations",
		]);
		expect(phoneBarKeys(ALL, ["news", "news"])).toEqual([
			"news",
			"calendar",
			"people",
		]);
	});
	it("handles nobody-can-see-anything", () => {
		expect(phoneBarKeys([], ["calendar"])).toEqual([]);
	});
});

describe("parsePhoneBar", () => {
	it("reads a cookie and ignores junk", () => {
		expect(parsePhoneBar("calendar, people,<script>")).toEqual([
			"calendar",
			"people",
		]);
		expect(parsePhoneBar("")).toBeNull();
		expect(parsePhoneBar(undefined)).toBeNull();
		expect(parsePhoneBar("a,b,c,d")).toEqual(["a", "b", "c"]);
	});
});

describe("toggleBarKey", () => {
	it("adds up to three and removes", () => {
		expect(toggleBarKey(["a"], "b")).toEqual(["a", "b"]);
		expect(toggleBarKey(["a", "b", "c"], "d")).toEqual(["a", "b", "c"]);
		expect(toggleBarKey(["a", "b"], "a")).toEqual(["b"]);
	});
});

describe("badges", () => {
	it("words each section's waiting count", () => {
		expect(badgeNote("calendar", 2)).toBe("2 requests to review");
		expect(badgeNote("services", 1)).toBe("1 person asking to serve");
		expect(badgeNote("groups", 0)).toBeUndefined();
		expect(badgeNote("news", 3)).toBe("3 waiting");
	});
	it("caps the badge label", () => {
		expect(badgeLabel(4)).toBe("4");
		expect(badgeLabel(12)).toBe("9+");
	});
});
