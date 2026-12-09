// Sign-in attempt limiter against a real database (docs/07 § 3.2).

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { checkAuthAttempt, recordAuthAttempt } from "../attempts";

const ip = "203.0.113.7";

async function fail(
	kind: "password" | "email_send",
	email: string,
	n: number,
	from = ip,
) {
	for (let i = 0; i < n; i++) await recordAuthAttempt(kind, email, from, false);
}

describe("sign-in attempt limiter", () => {
	beforeEach(resetTestDb);
	afterAll(disconnectTestDb);

	it("blocks a 6th wrong password for the same email (any capitalisation)", async () => {
		await fail("password", "Pastor@Example.com", 4);
		expect(
			(await checkAuthAttempt("password", "pastor@example.com", ip)).allowed,
		).toBe(true);
		await fail("password", "pastor@example.com", 1);
		const d = await checkAuthAttempt(
			"password",
			"PASTOR@example.com",
			"198.51.100.1",
		);
		expect(d).toMatchObject({ allowed: false });
	});

	it("does not count successful sign-ins as failures", async () => {
		for (let i = 0; i < 6; i++)
			await recordAuthAttempt("password", "a@example.com", ip, true);
		expect(
			(await checkAuthAttempt("password", "a@example.com", ip)).allowed,
		).toBe(true);
	});

	it("forgets failures older than the window", async () => {
		await fail("password", "b@example.com", 5);
		await db.authAttempt.updateMany({
			data: { createdAt: new Date(Date.now() - 16 * 60_000) },
		});
		expect(
			(await checkAuthAttempt("password", "b@example.com", ip)).allowed,
		).toBe(true);
	});

	it("blocks one network address guessing across many emails", async () => {
		for (let i = 0; i < 30; i++)
			await recordAuthAttempt("password", `u${i}@example.com`, ip, false);
		expect(
			(await checkAuthAttempt("password", "new@example.com", ip)).allowed,
		).toBe(false);
		expect(
			(await checkAuthAttempt("password", "new@example.com", "198.51.100.2"))
				.allowed,
		).toBe(true);
	});

	it("counts every sign-in email sent, and keeps kinds separate", async () => {
		for (let i = 0; i < 3; i++)
			await recordAuthAttempt("email_send", "c@example.com", ip, true);
		expect(
			(await checkAuthAttempt("email_send", "c@example.com", ip)).allowed,
		).toBe(false);
		expect(
			(await checkAuthAttempt("password", "c@example.com", ip)).allowed,
		).toBe(true);
		expect(
			(await checkAuthAttempt("password_reset", "c@example.com", ip)).allowed,
		).toBe(true);
	});
});
