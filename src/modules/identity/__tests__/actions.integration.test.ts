// Integration tests for identity actions — real Postgres.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _setModuleGrants, _updateUserRole } from "../actions";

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

describe("_updateUserRole", () => {
	it("promotes member to planner", async () => {
		const admin = seededUser("admin");
		const { changed } = await _updateUserRole(admin, {
			userId: "seed-user-member",
			newRole: "planner",
		});
		expect(changed).toBe(true);

		const row = await db.user.findUnique({
			where: { id: "seed-user-member" },
		});
		expect(row?.role).toBe("planner");
	});

	it("writes a user.role_changed audit with from/to roles + email", async () => {
		const admin = seededUser("admin");
		await _updateUserRole(admin, {
			userId: "seed-user-member",
			newRole: "admin",
		});

		const entry = await db.auditLog.findFirst({
			where: {
				entityType: "User",
				entityId: "seed-user-member",
				action: "user.role_changed",
			},
		});
		expect(entry).not.toBeNull();
		expect(entry?.metadata).toMatchObject({
			fromRole: "member",
			toRole: "admin",
			email: "member@dev.local",
		});
	});

	it("no-op when newRole matches current role — no audit, changed: false", async () => {
		const admin = seededUser("admin");
		const { changed } = await _updateUserRole(admin, {
			userId: "seed-user-planner",
			newRole: "planner",
		});
		expect(changed).toBe(false);

		const auditCount = await db.auditLog.count({
			where: {
				entityType: "User",
				entityId: "seed-user-planner",
				action: "user.role_changed",
			},
		});
		expect(auditCount).toBe(0);
	});

	it("throws NotFoundError for unknown userId", async () => {
		const admin = seededUser("admin");
		await expect(
			_updateUserRole(admin, { userId: "no-such-user", newRole: "planner" }),
		).rejects.toThrow(NotFoundError);
	});
});

describe("_setModuleGrants", () => {
	const none = {
		people: "none",
		services: "none",
		calendar: "none",
		registrations: "none",
		groups: "none",
		prayer: "none",
		checkins: "none",
		present: "none",
		kids: "none",
	} as const;

	it("admin grants, changes and removes access, with one audit row per save", async () => {
		const admin = seededUser("admin");
		await _setModuleGrants(admin, {
			userId: "seed-user-member",
			grants: { ...none, services: "edit", calendar: "view", prayer: "view" },
		});
		let rows = await db.moduleGrant.findMany({
			where: { userId: "seed-user-member" },
			orderBy: { module: "asc" },
		});
		expect(rows.map((r) => [r.module, r.level])).toEqual([
			["services", "edit"],
			["calendar", "view"],
			["prayer", "view"],
		]);

		await _setModuleGrants(admin, {
			userId: "seed-user-member",
			grants: { ...none, services: "manage" },
		});
		rows = await db.moduleGrant.findMany({
			where: { userId: "seed-user-member" },
		});
		expect(rows.map((r) => [r.module, r.level])).toEqual([
			["services", "manage"],
		]);

		const audits = await db.auditLog.findMany({
			where: { action: "user.grants_changed", entityId: "seed-user-member" },
		});
		expect(audits).toHaveLength(2);
	});

	it("saving the same access twice writes no second audit row", async () => {
		const admin = seededUser("admin");
		const input = {
			userId: "seed-user-member",
			grants: { ...none, people: "view" },
		};
		await _setModuleGrants(admin, input);
		const second = await _setModuleGrants(admin, input);
		expect(second.changed).toBe(false);
		expect(
			await db.auditLog.count({ where: { action: "user.grants_changed" } }),
		).toBe(1);
	});

	it("non-admins cannot change access", async () => {
		await expect(
			_setModuleGrants(seededUser("planner"), {
				userId: "seed-user-member",
				grants: { ...none, services: "manage" },
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});
});
