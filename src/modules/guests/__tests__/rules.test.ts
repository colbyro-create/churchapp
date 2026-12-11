import { describe, expect, it } from "vitest";
import {
	canReuseGuestRecord,
	GUEST_DAILY_LIMIT_PER_EMAIL,
	GUEST_HOURLY_LIMIT,
	overGuestLimit,
	sameName,
} from "../rules";
import { guestSchema } from "../schema";

const g = { email: "ann@example.com", firstName: "Ann", lastName: "Smith" };
const rec = {
	createdVia: "guest",
	userId: null,
	email: "Ann@Example.com",
	firstName: "ann ",
	lastName: "SMITH",
};

describe("guest rules", () => {
	it("compares names loosely", () => {
		expect(sameName("José", "jose")).toBe(true);
		expect(sameName("Ann  Marie", "ann marie")).toBe(true);
		expect(sameName("Ann", "Anne")).toBe(false);
	});

	it("reuses only an earlier guest record with the same name and email", () => {
		expect(canReuseGuestRecord(rec, g)).toBe(true);
		expect(canReuseGuestRecord({ ...rec, userId: "u1" }, g)).toBe(false);
		expect(canReuseGuestRecord({ ...rec, createdVia: null }, g)).toBe(false);
		expect(canReuseGuestRecord({ ...rec, firstName: "Bob" }, g)).toBe(false);
		expect(canReuseGuestRecord({ ...rec, email: "x@example.com" }, g)).toBe(
			false,
		);
	});

	it("limits new records per email and per hour", () => {
		expect(overGuestLimit(0, 0)).toBe(false);
		expect(overGuestLimit(GUEST_DAILY_LIMIT_PER_EMAIL, 0)).toBe(true);
		expect(overGuestLimit(0, GUEST_HOURLY_LIMIT)).toBe(true);
	});

	it("needs a name, a real email and the 18+ box", () => {
		const ok = guestSchema.safeParse({ ...g, adult: true, phone: "" });
		expect(ok.success).toBe(true);
		expect(guestSchema.safeParse({ ...g, adult: false }).success).toBe(false);
		expect(
			guestSchema.safeParse({ ...g, email: "nope", adult: true }).success,
		).toBe(false);
		expect(
			guestSchema.safeParse({ ...g, phone: "abc", adult: true }).success,
		).toBe(false);
	});
});
