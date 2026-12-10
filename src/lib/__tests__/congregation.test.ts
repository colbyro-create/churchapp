import { describe, expect, it } from "vitest";
import {
	isCongregationHost,
	memberDestination,
	safeMyReturn,
	usesCongregationApp,
} from "../congregation";

describe("usesCongregationApp", () => {
	it("sends only members to the congregation app", () => {
		expect(usesCongregationApp("member")).toBe(true);
		for (const r of [
			"admin",
			"staff",
			"planner",
			"leader",
			"volunteer",
		] as const) {
			expect(usesCongregationApp(r)).toBe(false);
		}
	});
});

describe("memberDestination", () => {
	it("keeps sign-up links working", () => {
		expect(memberDestination("/registrations/abc", "p1")).toBe(
			"/my/signups/abc",
		);
		expect(memberDestination("/registrations/abc?x=1", "p1")).toBe(
			"/my/signups/abc",
		);
		expect(memberDestination("/registrations/abc/roster", "p1")).toBe(
			"/my/events",
		);
		expect(memberDestination("/registrations", "p1")).toBe("/my/events");
	});

	it("sends profile and family pages to the right tab", () => {
		expect(memberDestination("/people/p1", "p1")).toBe("/my/profile");
		expect(memberDestination("/people/p1/edit", "p1")).toBe("/my/profile");
		expect(memberDestination("/people/kid", "p1")).toBe("/my/family");
		expect(memberDestination("/people/kid", null)).toBe("/my/family");
		expect(memberDestination("/households/h1/add-child", "p1")).toBe(
			"/my/family",
		);
	});

	it("sends everything else home", () => {
		expect(memberDestination("/", "p1")).toBe("/my");
		expect(memberDestination("/calendar", "p1")).toBe("/my");
		expect(memberDestination("/admin/users", "p1")).toBe("/my");
		expect(memberDestination("", null)).toBe("/my");
	});
});

describe("safeMyReturn", () => {
	it("accepts plain congregation paths", () => {
		expect(safeMyReturn("/my")).toBe("/my");
		expect(safeMyReturn("/my/family")).toBe("/my/family");
		expect(safeMyReturn("/my/profile?saved=1")).toBe("/my/profile?saved=1");
	});

	it("rejects anything else", () => {
		for (const bad of [
			null,
			undefined,
			42,
			"",
			"/",
			"/people/p1",
			"/myself",
			"//evil.example",
			"/my//evil.example",
			"/my/../admin",
			"https://evil.example/my",
			"/my/a b",
		]) {
			expect(safeMyReturn(bad)).toBeNull();
		}
	});
});

describe("isCongregationHost", () => {
	it("matches the my. address only", () => {
		expect(isCongregationHost("my.heartcitychurch.net")).toBe(true);
		expect(isCongregationHost("MY.heartcitychurch.net:443")).toBe(true);
		expect(isCongregationHost("leaders.heartcitychurch.net")).toBe(false);
		expect(isCongregationHost("churchapp-eight.vercel.app")).toBe(false);
		expect(isCongregationHost("localhost:3000")).toBe(false);
		expect(isCongregationHost(null)).toBe(false);
	});
});
