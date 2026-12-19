import { describe, expect, it } from "vitest";
import { freeSlug, isSafeLink, onHomeNow, parseBody, slugify } from "../rules";

describe("slugs", () => {
	it("makes short web addresses", () => {
		expect(slugify("Christmas Eve — 5 PM!")).toBe("christmas-eve-5-pm");
		expect(slugify("¡¡¡")).toBe("page");
		expect(freeSlug("vbs", new Set(["vbs", "vbs-2"]))).toBe("vbs-3");
		expect(freeSlug("vbs", new Set())).toBe("vbs");
	});
});

describe("parseBody", () => {
	it("splits paragraphs and turns web addresses into links", () => {
		const p = parseBody(
			"Join us!\nBring a friend.\n\nMore at https://heartcitychurch.net/vbs.",
		);
		expect(p).toHaveLength(2);
		expect(p[0]).toEqual([
			[{ text: "Join us!" }],
			[{ text: "Bring a friend." }],
		]);
		expect(p[1][0]).toEqual([
			{ text: "More at " },
			{
				text: "https://heartcitychurch.net/vbs",
				href: "https://heartcitychurch.net/vbs",
			},
			{ text: "." },
		]);
	});
	it("never links javascript: or other schemes", () => {
		const p = parseBody("javascript:alert(1) and mailto:a@b.c");
		expect(p[0][0].every((s) => !s.href)).toBe(true);
	});
});

describe("isSafeLink", () => {
	it("allows web links and app paths only", () => {
		expect(isSafeLink("https://heartcitytx.churchcenter.com/giving")).toBe(
			true,
		);
		expect(isSafeLink("/my/events")).toBe(true);
		expect(isSafeLink("//evil.example")).toBe(false);
		expect(isSafeLink("javascript:alert(1)")).toBe(false);
		expect(isSafeLink("data:text/html,hi")).toBe(false);
	});
});

describe("onHomeNow", () => {
	const now = new Date("2026-12-19T12:00:00Z");
	const base = {
		visibility: "public" as const,
		onHome: true,
		homeFrom: null,
		homeUntil: null,
	};
	it("needs Public, the Home box and today inside the dates", () => {
		expect(onHomeNow(base, now)).toBe(true);
		expect(onHomeNow({ ...base, visibility: "link" }, now)).toBe(false);
		expect(onHomeNow({ ...base, onHome: false }, now)).toBe(false);
		expect(
			onHomeNow({ ...base, homeFrom: new Date("2026-12-20T00:00:00Z") }, now),
		).toBe(false);
		expect(
			onHomeNow({ ...base, homeUntil: new Date("2026-12-18T00:00:00Z") }, now),
		).toBe(false);
	});
});
