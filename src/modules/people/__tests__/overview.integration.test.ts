// People overview against a real database: children (18 and under) never
// reach leaders, duplicates only for people.merge, members are refused.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { getPeopleOverview } from "../overview";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { people: "view" },
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const now = new Date("2026-12-10T12:00:00Z");

beforeEach(async () => {
	await resetTestDb();
	// The newest profile is a child.
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: {
			birthdate: new Date("2015-03-01T00:00:00Z"),
			gender: "female",
			createdAt: new Date("2099-01-01T00:00:00Z"),
		},
	});
});
afterAll(disconnectTestDb);

describe("people overview", () => {
	it("admins see the child among new profiles and in the age chart", async () => {
		const o = await getPeopleOverview(admin, now);
		expect(o.recent[0]?.id).toBe("seed-person-ellie");
		const kids = o.stats?.ageByGender.find((b) => b.key === "6-12");
		expect(kids?.female).toBe(1);
		expect(o.duplicates).not.toBeNull();
	});

	it("leaders never get children, charts or duplicates they can't use", async () => {
		const o = await getPeopleOverview(leader, now);
		expect(o.recent.some((p) => p.id === "seed-person-ellie")).toBe(false);
		expect(o.stats?.ageByGender.some((b) => b.key === "6-12") ?? false).toBe(
			false,
		);
		expect(o.duplicates).toBeNull();
	});

	it("members can't open it", async () => {
		await expect(getPeopleOverview(member, now)).rejects.toThrow(
			ForbiddenError,
		);
	});
});
