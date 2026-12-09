// Planning Center import against a real database: preview matches what the
// import does, families stay together, re-running doesn't duplicate, blanks
// never erase, and only admins/staff can import.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _previewImport, _runImportBatch } from "../actions";
import type { ImportRecord } from "../records";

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
	grants: { people: "manage" },
};
const today = new Date("2026-12-10T12:00:00Z");

function rec(over: Partial<ImportRecord>): ImportRecord {
	return {
		row: 2,
		pcoId: null,
		firstName: "A",
		nickname: null,
		middleName: null,
		lastName: "B",
		email: null,
		phone: null,
		birthdate: null,
		anniversary: null,
		gender: null,
		maritalStatus: null,
		membership: null,
		inactive: false,
		child: false,
		addressLine1: null,
		addressLine2: null,
		city: null,
		state: null,
		postalCode: null,
		householdKey: null,
		householdName: null,
		householdPrimary: false,
		...over,
	};
}

const family = [
	rec({
		row: 2,
		pcoId: "p1",
		firstName: "Carlos",
		lastName: "Rivera",
		email: "carlos@x.com",
		membership: "Member",
		householdKey: "h1",
		householdName: "Rivera Household",
		householdPrimary: true,
		city: "Angleton",
	}),
	rec({
		row: 3,
		pcoId: "p2",
		firstName: "Ana",
		lastName: "Rivera",
		membership: "Member",
		householdKey: "h1",
	}),
	rec({
		row: 4,
		pcoId: "p3",
		firstName: "Lucia",
		lastName: "Rivera",
		birthdate: "2016-05-05",
		householdKey: "h1",
	}),
	rec({
		row: 5,
		pcoId: "p4",
		firstName: "Gone",
		lastName: "Away",
		inactive: true,
	}),
];

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("permissions", () => {
	it("leaders can't preview or import, even with People: manage", async () => {
		await expect(
			_previewImport(leader, { records: family, skipInactive: true }),
		).rejects.toThrow(ForbiddenError);
		await expect(
			_runImportBatch(leader, { records: family, skipInactive: true }),
		).rejects.toThrow(ForbiddenError);
	});
});

describe("preview then import", () => {
	it("preview saves nothing and matches the import result", async () => {
		const before = await db.person.count();
		const preview = await _previewImport(
			admin,
			{ records: family, skipInactive: true },
			{ today },
		);
		expect(preview.summary).toMatchObject({
			create: 3,
			update: 0,
			skip: 1,
			newHouseholds: 1,
		});
		expect(await db.person.count()).toBe(before);

		const result = await _runImportBatch(
			admin,
			{ records: family, skipInactive: true },
			{ today },
		);
		expect(result).toEqual({ created: 3, updated: 0, skipped: 1 });
		expect(await db.person.count()).toBe(before + 3);
	});

	it("keeps the family together with the right roles and status", async () => {
		await _runImportBatch(
			admin,
			{ records: family, skipInactive: true },
			{ today },
		);
		const household = await db.household.findUniqueOrThrow({
			where: { pcoId: "h1" },
			include: { memberships: { include: { person: true } } },
		});
		expect(household.name).toBe("Rivera Household");
		const roles = Object.fromEntries(
			household.memberships.map((m) => [m.person.firstName, m.role]),
		);
		expect(roles).toEqual({ Carlos: "head", Ana: "adult", Lucia: "child" });
		const carlos = household.memberships.find(
			(m) => m.person.firstName === "Carlos",
		)?.person;
		expect(household.primaryPersonId).toBe(carlos?.id);
		expect(carlos?.householdId).toBe(household.id);
		const member = await db.membershipStatus.findUniqueOrThrow({
			where: { name: "Member" },
		});
		expect(carlos?.membershipStatusId).toBe(member.id);
		expect(
			await db.auditLog.count({ where: { action: "people.imported" } }),
		).toBe(1);
	});

	it("running it again updates instead of duplicating, and blanks don't erase", async () => {
		await _runImportBatch(
			admin,
			{ records: family, skipInactive: true },
			{ today },
		);
		const count = await db.person.count();
		const again = [
			rec({
				row: 2,
				pcoId: "p1",
				firstName: "Carlos",
				lastName: "Rivera",
				phone: "979-555-0101",
				city: null,
				householdKey: "h1",
				householdPrimary: true,
			}),
		];
		const result = await _runImportBatch(
			admin,
			{ records: again, skipInactive: true },
			{ today },
		);
		expect(result).toEqual({ created: 0, updated: 1, skipped: 0 });
		expect(await db.person.count()).toBe(count);
		const carlos = await db.person.findUniqueOrThrow({
			where: { pcoId: "p1" },
		});
		expect(carlos.phone).toBe("979-555-0101");
		expect(carlos.city).toBe("Angleton");
		expect(await db.household.count({ where: { pcoId: "h1" } })).toBe(1);
	});

	it("matches someone already here by email + name, and records their Planning Center ID", async () => {
		const result = await _runImportBatch(
			admin,
			{
				records: [
					rec({
						pcoId: "p9",
						firstName: "Pat",
						lastName: "Nguyen",
						email: "pat.nguyen@example.com",
						phone: "1",
					}),
				],
				skipInactive: true,
			},
			{ today },
		);
		expect(result.updated).toBe(1);
		const pat = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-pat" },
		});
		expect(pat.pcoId).toBe("p9");
		expect(pat.phone).toBe("1");
	});

	it("families split across batches still end up in one household", async () => {
		await _runImportBatch(
			admin,
			{ records: family.slice(0, 1), skipInactive: true },
			{ today },
		);
		await _runImportBatch(
			admin,
			{ records: family.slice(1), skipInactive: true },
			{ today },
		);
		const h = await db.household.findUniqueOrThrow({
			where: { pcoId: "h1" },
			include: { memberships: true },
		});
		expect(h.memberships).toHaveLength(3);
	});
});
