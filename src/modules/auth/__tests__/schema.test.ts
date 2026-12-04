import { describe, expect, it } from "vitest";
import {
	changePasswordSchema,
	sendMagicLinkSchema,
	signInWithPasswordSchema,
	verifyEmailCodeSchema,
} from "../schema";

describe("auth schemas", () => {
	it("normalises email to trimmed lower case", () => {
		const parsed = sendMagicLinkSchema.parse({
			email: "  Pastor@HeartCityChurch.net ",
		});
		expect(parsed.email).toBe("pastor@heartcitychurch.net");
	});

	it("rejects an invalid email", () => {
		expect(
			sendMagicLinkSchema.safeParse({ email: "not-an-email" }).success,
		).toBe(false);
	});

	it("requires a password for password sign-in", () => {
		expect(
			signInWithPasswordSchema.safeParse({ email: "a@b.co", password: "" })
				.success,
		).toBe(false);
	});

	it("caps absurdly long input", () => {
		expect(
			signInWithPasswordSchema.safeParse({
				email: "a@b.co",
				password: "x".repeat(201),
			}).success,
		).toBe(false);
	});

	it("accepts a 6-digit code, ignoring spaces", () => {
		const parsed = verifyEmailCodeSchema.parse({
			email: "a@b.co",
			code: "123 456",
		});
		expect(parsed.code).toBe("123456");
	});

	it("rejects codes that aren't digits or are too short", () => {
		expect(
			verifyEmailCodeSchema.safeParse({ email: "a@b.co", code: "12ab56" })
				.success,
		).toBe(false);
		expect(
			verifyEmailCodeSchema.safeParse({ email: "a@b.co", code: "123" }).success,
		).toBe(false);
	});

	it("requires matching passwords of at least 8 characters", () => {
		expect(
			changePasswordSchema.safeParse({ password: "short", confirm: "short" })
				.success,
		).toBe(false);
		expect(
			changePasswordSchema.safeParse({
				password: "long enough",
				confirm: "different!",
			}).success,
		).toBe(false);
		expect(
			changePasswordSchema.safeParse({
				password: "long enough",
				confirm: "long enough",
			}).success,
		).toBe(true);
	});
});
