// People reads under the Step 3 rules (docs/07 § 3.3–3.4): members see only
// themselves + their household; children (18 and under) are visible only to
// admins, staff and their own household.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type {
	AppRole,
	AppUser,
	ModuleGrants,
} from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { getPerson, listPeople } from "../queries";

const TODAY = new Date("2026-12-08T12:00:00Z");

function viewer(
	role: AppRole,
	personId: string | null,
	grants: ModuleGrants = {},
): AppUser {
	return {
		id: `viewer-${role}`,
		clerkId: null,
		role,
		firstName: "Test",
		lastName: role,
		email: `${role}@test.local`,
		campusId: "seed-campus-main",
		personId,
		grants,
	};
}

beforeEach(async () => {
	await resetTestDb();
	// Ellie Thompson (in the Thompson household) is 10 years old.
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2016-05-01T00:00:00Z") },
	});
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("listPeople", () => {
	it("members have no directory", async () => {
		await expect(
			listPeople(viewer("member", "seed-person-member")),
		).rejects.toThrow(ForbiddenError);
	});

	it("a leader without a People grant has no directory", async () => {
		await expect(listPeople(viewer("leader", null))).rejects.toThrow(
			ForbiddenError,
		);
	});

	it("admins and staff see children; leaders with access don't", async () => {
		const ids = async (u: AppUser) =>
			(await listPeople(u, { today: TODAY })).map((p) => p.id);
		expect(await ids(viewer("admin", null))).toContain("seed-person-ellie");
		expect(await ids(viewer("staff", null))).toContain("seed-person-ellie");
		const leaderIds = await ids(viewer("leader", null, { people: "view" }));
		expect(leaderIds).toContain("seed-person-mike");
		expect(leaderIds).not.toContain("seed-person-ellie");
		expect(await ids(viewer("planner", null))).not.toContain(
			"seed-person-ellie",
		);
	});
});

describe("getPerson", () => {
	it("a member can read their own record", async () => {
		const p = await getPerson(
			viewer("member", "seed-person-member"),
			"seed-person-member",
			{ today: TODAY },
		);
		expect(p?.id).toBe("seed-person-member");
	});

	it("a member cannot read someone outside their household", async () => {
		await expect(
			getPerson(viewer("member", "seed-person-member"), "seed-person-mike", {
				today: TODAY,
			}),
		).rejects.toThrow(ForbiddenError);
	});

	it("a parent can read their own child", async () => {
		const p = await getPerson(
			viewer("member", "seed-person-mike"),
			"seed-person-ellie",
			{ today: TODAY },
		);
		expect(p?.firstName).toBe("Ellie");
	});

	it("a leader with People access gets 'not found' for a child", async () => {
		const p = await getPerson(
			viewer("leader", null, { people: "view" }),
			"seed-person-ellie",
			{ today: TODAY },
		);
		expect(p).toBeNull();
	});

	it("a leader doesn't see a child's name in a parent's household list", async () => {
		const p = await getPerson(
			viewer("leader", null, { people: "view" }),
			"seed-person-mike",
			{ today: TODAY },
		);
		const names = p?.household?.members.map((m) => m.firstName) ?? [];
		expect(names).toContain("Sarah");
		expect(names).not.toContain("Ellie");
	});

	it("staff see the child", async () => {
		const p = await getPerson(viewer("staff", null), "seed-person-ellie", {
			today: TODAY,
		});
		expect(p?.firstName).toBe("Ellie");
	});
});
