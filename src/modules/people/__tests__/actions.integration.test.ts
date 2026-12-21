// Integration tests for people actions. Real Postgres, fresh seed per test.
//
// Covers the allow-path and scoped-denial cases deferred from the unit test
// file (../actions.test.ts): admin/planner/member positive paths, the
// member-own scoping on _updatePerson (which requires a DB load before the
// permission check), and audit-log side effects.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _createPerson, _softDeletePerson, _updatePerson } from "../actions";

// Seeded user/person IDs are stable; see prisma/seed-fixtures.ts.
function seededUser(role: "admin" | "planner" | "member"): AppUser {
	const byRole = {
		admin: { id: "seed-user-admin", personId: "seed-person-admin" },
		planner: { id: "seed-user-planner", personId: "seed-person-planner" },
		member: { id: "seed-user-member", personId: "seed-person-member" },
	}[role];
	return {
		id: byRole.id,
		clerkId: null,
		role,
		firstName: "Dev",
		lastName: role,
		email: `${role}@dev.local`,
		campusId: "seed-campus-main",
		personId: byRole.personId,
	};
}

beforeEach(async () => {
	await resetTestDb();
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("_createPerson", () => {
	it("admin creates a Person and the row persists", async () => {
		const admin = seededUser("admin");
		const { id } = await _createPerson(admin, {
			firstName: "Grace",
			lastName: "Hopper",
			email: "grace@example.com",
			phone: "555-0106",
			campusId: "seed-campus-main",
			birthdate: null,
		});

		const row = await db.person.findUnique({ where: { id } });
		expect(row).not.toBeNull();
		expect(row?.firstName).toBe("Grace");
		expect(row?.lastName).toBe("Hopper");
		expect(row?.deletedAt).toBeNull();
		expect(row?.campusId).toBe("seed-campus-main");
	});

	it("writes a person.created audit entry", async () => {
		const admin = seededUser("admin");
		const { id } = await _createPerson(admin, {
			firstName: "Ada",
			lastName: "Byron",
			email: null,
			phone: null,
			campusId: "seed-campus-main",
			birthdate: null,
		});

		const entry = await db.auditLog.findFirst({
			where: { entityType: "Person", entityId: id, action: "person.created" },
		});
		expect(entry).not.toBeNull();
		expect(entry?.actorUserId).toBe(admin.id);
	});

	it("rejects an unknown campusId with ValidationError-shape", async () => {
		const admin = seededUser("admin");
		await expect(
			_createPerson(admin, {
				firstName: "Tim",
				lastName: "BernersLee",
				email: null,
				phone: null,
				campusId: "does-not-exist",
				birthdate: null,
			}),
		).rejects.toMatchObject({ code: "VALIDATION" });
	});
});

describe("_updatePerson", () => {
	const UPDATE_BASE = {
		firstName: "Mike",
		lastName: "Thompson",
		email: "mike.thompson@example.com",
		phone: null as string | null,
		campusId: "seed-campus-main",
		birthdate: null as string | null,
	};

	it("admin can edit any Person", async () => {
		const admin = seededUser("admin");
		await _updatePerson(admin, {
			...UPDATE_BASE,
			id: "seed-person-mike",
			firstName: "Michael",
			phone: "555-0199",
		});

		const row = await db.person.findUnique({
			where: { id: "seed-person-mike" },
		});
		expect(row?.firstName).toBe("Michael");
		expect(row?.phone).toBe("555-0199");
	});

	it("member can update their own Person (resource-scoped allow)", async () => {
		const member = seededUser("member");
		await _updatePerson(member, {
			...UPDATE_BASE,
			id: "seed-person-member",
			firstName: "Dev",
			lastName: "Member (edited)",
			email: "member@dev.local",
		});

		const row = await db.person.findUnique({
			where: { id: "seed-person-member" },
		});
		expect(row?.lastName).toBe("Member (edited)");
	});

	it("member cannot update someone else's Person (scoped denial)", async () => {
		const member = seededUser("member");
		await expect(
			_updatePerson(member, {
				...UPDATE_BASE,
				id: "seed-person-admin",
				firstName: "Hacked",
			}),
		).rejects.toThrow(ForbiddenError);

		// Database unchanged.
		const row = await db.person.findUnique({
			where: { id: "seed-person-admin" },
		});
		expect(row?.firstName).toBe("Dev");
	});

	it("throws NotFoundError for missing id", async () => {
		const admin = seededUser("admin");
		await expect(
			_updatePerson(admin, { ...UPDATE_BASE, id: "no-such-person" }),
		).rejects.toThrow(NotFoundError);
	});

	it("throws NotFoundError for already-soft-deleted Person", async () => {
		const admin = seededUser("admin");
		await _softDeletePerson(admin, { id: "seed-person-pat" });
		await expect(
			_updatePerson(admin, {
				...UPDATE_BASE,
				id: "seed-person-pat",
				firstName: "Patrick",
			}),
		).rejects.toThrow(NotFoundError);
	});
});

describe("_updatePerson ownOnly (members app Edit my info)", () => {
	// The members-app form sends no campus/status — exactly what made an
	// admin's own save crash before.
	const OWN_FORM = {
		firstName: "Dev",
		lastName: "Admin",
		email: "admin@dev.local",
		phone: "555-0142",
		campusId: null,
		membershipStatusId: null,
		joinDate: null,
		birthdate: null as string | null,
	};

	it("an admin saving their own info without church fields fails on the full path", async () => {
		const admin = seededUser("admin");
		await expect(
			_updatePerson(admin, { ...OWN_FORM, id: "seed-person-admin" }),
		).rejects.toThrow();
	});

	it("an admin saving their own info with ownOnly works and keeps campus", async () => {
		const admin = seededUser("admin");
		const before = await db.person.findUnique({
			where: { id: "seed-person-admin" },
		});
		await _updatePerson(
			admin,
			{ ...OWN_FORM, id: "seed-person-admin" },
			{ ownOnly: true },
		);
		const row = await db.person.findUnique({
			where: { id: "seed-person-admin" },
		});
		expect(row?.phone).toBe("555-0142");
		expect(row?.campusId).toBe(before?.campusId);
		expect(row?.membershipStatusId).toBe(before?.membershipStatusId);
	});

	it("ownOnly refuses someone else's record, even for an admin", async () => {
		const admin = seededUser("admin");
		await expect(
			_updatePerson(
				admin,
				{ ...OWN_FORM, id: "seed-person-mike" },
				{ ownOnly: true },
			),
		).rejects.toThrow(NotFoundError);
	});
});

describe("_softDeletePerson", () => {
	it("admin soft-deletes; row remains with deletedAt set", async () => {
		const admin = seededUser("admin");
		await _softDeletePerson(admin, { id: "seed-person-mike" });

		const row = await db.person.findUnique({
			where: { id: "seed-person-mike" },
		});
		expect(row).not.toBeNull();
		expect(row?.deletedAt).toBeInstanceOf(Date);
	});

	it("writes a person.deleted audit entry", async () => {
		const admin = seededUser("admin");
		await _softDeletePerson(admin, { id: "seed-person-mike" });

		const entry = await db.auditLog.findFirst({
			where: {
				entityType: "Person",
				entityId: "seed-person-mike",
				action: "person.deleted",
			},
		});
		expect(entry).not.toBeNull();
	});

	it("second delete on the same Person → NotFoundError", async () => {
		const admin = seededUser("admin");
		await _softDeletePerson(admin, { id: "seed-person-mike" });
		await expect(
			_softDeletePerson(admin, { id: "seed-person-mike" }),
		).rejects.toThrow(NotFoundError);
	});
});
