import { describe, expect, it } from "vitest";
import { givingUrl } from "../giving";

describe("givingUrl", () => {
	it("accepts an https link", () => {
		expect(givingUrl("https://give.example.org/heartcity")).toBe(
			"https://give.example.org/heartcity",
		);
		expect(givingUrl("  https://give.example.org/  ")).toBe(
			"https://give.example.org/",
		);
	});
	it("ignores missing, broken or unsafe links", () => {
		for (const bad of [
			undefined,
			"",
			"not a url",
			"http://give.example.org",
			"javascript:alert(1)",
		]) {
			expect(givingUrl(bad)).toBeNull();
		}
	});
});
