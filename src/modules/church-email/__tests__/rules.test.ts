import { describe, expect, it } from "vitest";
import {
	anniversaryYears,
	fillEmail,
	isOnDay,
	joinNames,
	matchingDays,
	planRecipients,
	skippedText,
} from "../rules";

const today = new Date("2026-12-12T12:00:00Z");
const adult = (
	over: Partial<Parameters<typeof planRecipients>[0][0]> = {},
) => ({
	id: "a",
	firstName: "Ann",
	nickname: null,
	email: "ann@example.com",
	birthdate: new Date("1980-05-01"),
	emailOptOutAt: null,
	...over,
});

describe("church email rules", () => {
	it("fills names and years", () => {
		expect(
			fillEmail("Happy {years} anniversary, {first_name}!", {
				firstName: "Ann & Bob",
				years: 22,
			}),
		).toBe("Happy 22nd anniversary, Ann & Bob!");
		expect(fillEmail("Happy {years} anniversary!", { firstName: "x" })).toBe(
			"Happy anniversary!",
		);
		expect(fillEmail("From {church}", { firstName: "x" })).toBe(
			"From Heart City Church",
		);
	});

	it("joins names", () => {
		expect(joinNames(["Ann"])).toBe("Ann");
		expect(joinNames(["Ann", "Bob"])).toBe("Ann & Bob");
		expect(joinNames(["Ann", "Bob", "Cy"])).toBe("Ann, Bob & Cy");
		expect(joinNames(["Ann", "Ann"])).toBe("Ann");
	});

	it("never emails children, and counts who was skipped", () => {
		const plan = planRecipients(
			[
				adult(),
				adult({ id: "b", firstName: "Bob", email: "ANN@example.com " }),
				adult({ id: "kid", birthdate: new Date("2015-01-01") }),
				adult({ id: "teen", birthdate: new Date("2008-12-13") }),
				adult({ id: "none", email: null }),
				adult({ id: "bad", email: "not-an-email" }),
				adult({ id: "off", email: "off@example.com", emailOptOutAt: today }),
				adult({ id: "nobday", birthdate: null, email: "c@example.com" }),
			],
			today,
		);
		expect(plan.recipients).toEqual([
			{ email: "ann@example.com", personIds: ["a", "b"], names: "Ann & Bob" },
			{ email: "c@example.com", personIds: ["nobday"], names: "Ann" },
		]);
		expect(plan).toMatchObject({
			skippedChildren: 2,
			skippedNoEmail: 2,
			skippedOptOut: 1,
		});
		expect(skippedText(plan)).toBe(
			"Skipped: 2 children, 2 with no email, 1 who turned church emails off.",
		);
		expect(
			skippedText({ skippedChildren: 0, skippedNoEmail: 0, skippedOptOut: 0 }),
		).toBe("");
	});

	it("greets Feb 29 people on Feb 28 when there's no Feb 29", () => {
		expect(matchingDays("2027-02-28")).toEqual([
			{ month: 2, day: 28 },
			{ month: 2, day: 29 },
		]);
		expect(matchingDays("2028-02-28")).toEqual([{ month: 2, day: 28 }]);
		const leapling = new Date("1992-02-29");
		expect(isOnDay(leapling, "2027-02-28")).toBe(true);
		expect(isOnDay(leapling, "2028-02-28")).toBe(false);
		expect(isOnDay(leapling, "2028-02-29")).toBe(true);
		expect(isOnDay(new Date("1990-12-12"), "2026-12-12")).toBe(true);
	});

	it("counts anniversary years", () => {
		expect(anniversaryYears(new Date("2004-12-12"), "2026-12-12")).toBe(22);
		expect(anniversaryYears(new Date("2026-12-12"), "2026-12-12")).toBeNull();
	});
});
