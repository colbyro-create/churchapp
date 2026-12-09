// Stats against a real database: who can see them, children excluded for
// leaders, missing-info filter on the People list.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { listUpcomingAnniversaries } from "@/modules/dashboard/queries";
import { listPeople } from "@/modules/people/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { getPeopleStats } from "../queries";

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
const today = new Date("2026-12-10T12:00:00Z");

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2015-03-01T00:00:00Z") },
	});
});
afterAll(disconnectTestDb);

describe("people stats", () => {
	it("admins count children; leaders don't; members can't see stats", async () => {
		const total = await db.person.count({ where: { deletedAt: null } });
		const forAdmin = await getPeopleStats(admin, { today });
		expect(forAdmin.total).toBe(total);
		expect(forAdmin.includesChildren).toBe(true);
		const forLeader = await getPeopleStats(leader, { today });
		expect(forLeader.total).toBe(total - 1);
		expect(forLeader.byAge.some((b) => b.key === "6-12")).toBe(false);
		await expect(getPeopleStats(member, { today })).rejects.toThrow(
			ForbiddenError,
		);
	});

	it("the missing-info numbers match the People list filter", async () => {
		const stats = await getPeopleStats(admin, { today });
		for (const f of ["email", "phone", "birthdate", "household"] as const) {
			const rows = await listPeople(admin, { missing: f, today });
			expect(rows.length).toBe(stats.missing[f]);
		}
	});
});

describe("anniversaries card", () => {
	it("shows upcoming anniversaries with the years", async () => {
		await db.person.update({
			where: { id: "seed-person-pat" },
			data: { anniversary: new Date("2006-12-20T00:00:00Z") },
		});
		const rows = await listUpcomingAnniversaries(admin, { today });
		expect(rows).toMatchObject([
			{ personId: "seed-person-pat", daysAway: 10, years: 20 },
		]);
	});
});
