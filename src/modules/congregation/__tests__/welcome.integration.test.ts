// First-time welcome against a real database (docs/07 § 104).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _finishWelcome, needsWelcome } from "../welcome";

const member: AppUser = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

describe("welcome", () => {
	beforeEach(async () => {
		await resetTestDb();
	});
	afterAll(disconnectTestDb);

	it("shows once for a linked member, then stops after Finish / Not now", async () => {
		expect(await needsWelcome(member)).toBe(true);
		await _finishWelcome(member);
		expect(await needsWelcome(member)).toBe(false);
		const first = await db.user.findUniqueOrThrow({
			where: { id: member.id },
			select: { welcomedAt: true },
		});
		// A second finish keeps the first time.
		await _finishWelcome(member, new Date("2030-01-01T00:00:00Z"));
		const again = await db.user.findUniqueOrThrow({
			where: { id: member.id },
			select: { welcomedAt: true },
		});
		expect(again.welcomedAt).toEqual(first.welcomedAt);
	});

	it("never shows without a church record", async () => {
		expect(await needsWelcome({ ...member, personId: null })).toBe(false);
	});

	it("only changes your own account", async () => {
		await _finishWelcome(member);
		const admin = await db.user.findUniqueOrThrow({
			where: { id: "seed-user-admin" },
			select: { welcomedAt: true },
		});
		expect(admin.welcomedAt).toBeNull();
	});
});
