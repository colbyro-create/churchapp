import { describe, expect, it } from "vitest";
import { churchLink, httpsUrl } from "../church-links";

describe("church links (docs/07 § 50)", () => {
	it("uses the Planning Center connect card by default", () => {
		expect(churchLink("CONNECT_CARD_URL", {})).toBe(
			"https://heartcitytx.churchcenter.com/people/forms/1166315",
		);
	});
	it("links the Printify store; no outside facility link by default", () => {
		expect(churchLink("MERCH_URL", {})).toBe(
			"https://heartcitychurch.printify.me/",
		);
		expect(churchLink("FACILITY_RENTAL_URL", {})).toBeNull();
		expect(
			churchLink("MERCH_URL", { MERCH_URL: " https://shop.example.com " }),
		).toBe("https://shop.example.com/");
	});
	it("ignores anything that isn't https", () => {
		expect(httpsUrl("http://x.test")).toBeNull();
		expect(httpsUrl("javascript:alert(1)")).toBeNull();
		expect(httpsUrl("not a url")).toBeNull();
		expect(
			churchLink("FACILITY_RENTAL_URL", { FACILITY_RENTAL_URL: "ftp://x" }),
		).toBeNull();
	});
});
