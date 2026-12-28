import { describe, expect, it } from "vitest";
import { isInternalNav } from "../nav-progress";

const a = (href: string | null, extra: Record<string, string> = {}) =>
	({
		target: extra.target ?? "",
		getAttribute: (k: string) => (k === "href" ? href : (extra[k] ?? null)),
		hasAttribute: (k: string) => k in extra,
	}) as unknown as HTMLAnchorElement;
const click = {
	button: 0,
	metaKey: false,
	ctrlKey: false,
	shiftKey: false,
	altKey: false,
};
const here = new URL("https://app.test/calendar?date=2026-12-01");

describe("isInternalNav", () => {
	it("starts the bar for links to another page here", () => {
		expect(isInternalNav(a("/people"), click, here)).toBe(true);
		expect(isInternalNav(a("/calendar?date=2026-12-02#day"), click, here)).toBe(
			true,
		);
	});
	it("not for new tabs, other sites, downloads or #jumps", () => {
		expect(isInternalNav(a("/people"), { ...click, metaKey: true }, here)).toBe(
			false,
		);
		expect(isInternalNav(a("/people", { target: "_blank" }), click, here)).toBe(
			false,
		);
		expect(isInternalNav(a("https://example.com/x"), click, here)).toBe(false);
		expect(isInternalNav(a("/f.csv", { download: "" }), click, here)).toBe(
			false,
		);
		expect(isInternalNav(a("#top"), click, here)).toBe(false);
		expect(isInternalNav(a("/calendar?date=2026-12-01#day"), click, here)).toBe(
			false,
		);
		expect(isInternalNav(a(null), click, here)).toBe(false);
	});
});
