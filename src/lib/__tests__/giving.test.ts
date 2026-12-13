import { describe, expect, it } from "vitest";
import {
	CHURCH_CENTER_GIVING,
	churchGivingUrl,
	fundGivingUrl,
	givingUrl,
	isChurchCenter,
} from "../giving";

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

describe("Church Center giving (docs/07 § 82)", () => {
	it("falls back to the church's Church Center page", () => {
		expect(churchGivingUrl(undefined)).toBe(CHURCH_CENTER_GIVING);
		expect(churchGivingUrl("javascript:alert(1)")).toBe(CHURCH_CENTER_GIVING);
		expect(churchGivingUrl("https://give.example.org/x")).toBe(
			"https://give.example.org/x",
		);
	});
	it("knows Church Center links", () => {
		expect(isChurchCenter(CHURCH_CENTER_GIVING)).toBe(true);
		expect(isChurchCenter("https://evilchurchcenter.com/giving")).toBe(false);
		expect(isChurchCenter("https://give.example.org")).toBe(false);
	});
	it("links straight to a fund", () => {
		expect(fundGivingUrl(CHURCH_CENTER_GIVING, "youth-con-sponsorship")).toBe(
			"https://heartcitytx.churchcenter.com/giving/to/youth-con-sponsorship",
		);
		expect(fundGivingUrl("https://give.example.org/x", "tithe")).toBe(
			"https://give.example.org/x",
		);
		expect(fundGivingUrl(CHURCH_CENTER_GIVING, "../admin")).toBe(
			CHURCH_CENTER_GIVING,
		);
	});
});
