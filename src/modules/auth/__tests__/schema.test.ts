import { describe, expect, it } from "vitest";
import { sendMagicLinkSchema, signInWithPasswordSchema } from "../schema";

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
});
