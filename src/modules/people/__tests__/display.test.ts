import { describe, expect, it } from "vitest";
import {
	addressLines,
	displayName,
	formatLongDate,
	initials,
	yearsSince,
} from "../display";

describe("people display helpers", () => {
	it("uses the nickname when set", () => {
		expect(
			displayName({ firstName: "Robert", nickname: "Bob", lastName: "Smith" }),
		).toBe("Bob Smith");
		expect(
			displayName({ firstName: "Robert", nickname: " ", lastName: "Smith" }),
		).toBe("Robert Smith");
		expect(
			initials({ firstName: "Robert", nickname: "Bob", lastName: "Smith" }),
		).toBe("BS");
	});

	it("builds address lines and skips blanks", () => {
		expect(
			addressLines({
				addressLine1: "1 Main St",
				addressLine2: null,
				city: "Angleton",
				state: "TX",
				postalCode: "77515",
			}),
		).toEqual(["1 Main St", "Angleton, TX 77515"]);
		expect(
			addressLines({
				addressLine1: null,
				addressLine2: null,
				city: null,
				state: null,
				postalCode: null,
			}),
		).toEqual([]);
	});

	it("formats stored calendar dates without shifting the day", () => {
		expect(formatLongDate(new Date("1980-03-04T00:00:00Z"))).toBe(
			"March 4, 1980",
		);
		expect(formatLongDate(null)).toBeNull();
	});

	it("counts whole years, turning over on the day", () => {
		const d = new Date("2000-06-15T00:00:00Z");
		expect(yearsSince(d, new Date("2026-06-14T12:00:00Z"))).toBe(25);
		expect(yearsSince(d, new Date("2026-06-15T12:00:00Z"))).toBe(26);
	});
});
