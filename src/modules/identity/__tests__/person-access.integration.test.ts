// A profile's Permissions page (docs/07 § 137): per-area levels for one
// person, admin only; people without an account get them at first sign-in.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { provisionUserFromAuth } from "@/lib/auth/provision-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const { _setPersonAccess } = await import("../person-access-actions");
const { getPersonAccess } = await import("../person-access-queries");

const admin: AppUser = {
	id: "seed-user-admin",
	clerkId: null,
	role: "admin",
	firstName: "Dev",
	lastName: "Admin",
	email: "admin@dev.local",
	campusId: "seed-campus-main",
	personId: "seed-person-admin",
};
const staff: AppUser = { ...admin, id: "x-staff", role: "staff" };

const NONE = {
	people: "none",
	calendar: "none",
	checkins: "none",
	groups: "none",
	registrations: "none",
	services: "none",
	prayer: "none",
	present: "none",
} as const;

beforeEach(async () => {
	await resetTestDb();
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("_setPersonAccess", () => {
	it("only admins can change permissions", async () => {
		await expect(
			_setPersonAccess(staff, {
				personId: "seed-person-member",
				role: "leader",
				grants: { ...NONE, groups: "edit" },
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			getPersonAccess(staff, "seed-person-member"),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("gives a member areas: they become a leader with exactly those areas", async () => {
		const r = await _setPersonAccess(admin, {
			personId: "seed-person-member",
			role: "member",
			grants: { ...NONE, groups: "edit", services: "view" },
		});
		expect(r).toEqual({ kind: "account", role: "leader" });
		const u = await db.user.findUniqueOrThrow({
			where: { id: "seed-user-member" },
			include: { moduleGrants: true },
		});
		expect(u.role).toBe("leader");
		expect(
			Object.fromEntries(u.moduleGrants.map((g) => [g.module, g.level])),
		).toEqual({ groups: "edit", services: "view" });
		const audits = await db.auditLog.findMany({
			where: { entityId: "seed-user-member" },
			select: { action: true },
		});
		expect(audits.map((a) => a.action).sort()).toEqual([
			"user.grants_changed",
			"user.role_changed",
		]);
	});

	it("setting an area back to No access removes it", async () => {
		await _setPersonAccess(admin, {
			personId: "seed-person-member",
			role: "leader",
			grants: { ...NONE, groups: "edit", calendar: "manage" },
		});
		await _setPersonAccess(admin, {
			personId: "seed-person-member",
			role: "leader",
			grants: { ...NONE, calendar: "manage" },
		});
		const grants = await db.moduleGrant.findMany({
			where: { userId: "seed-user-member" },
		});
		expect(grants.map((g) => [g.module, g.level])).toEqual([
			["calendar", "manage"],
		]);
	});

	it("staff get no stored areas (they have everything)", async () => {
		await _setPersonAccess(admin, {
			personId: "seed-person-member",
			role: "staff",
			grants: { ...NONE, groups: "edit" },
		});
		const u = await db.user.findUniqueOrThrow({
			where: { id: "seed-user-member" },
			include: { moduleGrants: true },
		});
		expect(u.role).toBe("staff");
		expect(u.moduleGrants).toEqual([]);
	});

	it("an admin can't change their own role from their profile", async () => {
		await expect(
			_setPersonAccess(admin, {
				personId: "seed-person-admin",
				role: "member",
				grants: NONE,
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("children can't have permissions", async () => {
		await expect(
			_setPersonAccess(admin, {
				personId: "seed-person-ellie",
				role: "leader",
				grants: { ...NONE, groups: "view" },
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("no account yet: levels wait on an invite and start at first sign-in", async () => {
		const r = await _setPersonAccess(admin, {
			personId: "seed-person-mike",
			role: "member",
			grants: { ...NONE, checkins: "edit", present: "manage" },
		});
		expect(r).toEqual({ kind: "invite", role: "leader" });
		const info = await getPersonAccess(admin, "seed-person-mike");
		expect(info?.pending?.grants).toEqual({
			checkins: "edit",
			present: "edit",
		});

		const u = await provisionUserFromAuth(
			{
				authUserId: "auth-mike",
				email: "mike.thompson@example.com",
				firstName: "Mike",
				lastName: "Thompson",
			},
			{ id: true, role: true },
		);
		expect(u.role).toBe("leader");
		const grants = await db.moduleGrant.findMany({ where: { userId: u.id } });
		expect(Object.fromEntries(grants.map((g) => [g.module, g.level]))).toEqual({
			checkins: "edit",
			present: "edit",
		});
	});

	it("no account and back to Member: the waiting invite is cancelled", async () => {
		await _setPersonAccess(admin, {
			personId: "seed-person-mike",
			role: "leader",
			grants: { ...NONE, groups: "view" },
		});
		const r = await _setPersonAccess(admin, {
			personId: "seed-person-mike",
			role: "member",
			grants: NONE,
		});
		expect(r.kind).toBe("none");
		const info = await getPersonAccess(admin, "seed-person-mike");
		expect(info?.pending).toBeNull();
	});

	it("no email: refused", async () => {
		await db.person.update({
			where: { id: "seed-person-mike" },
			data: { email: null },
		});
		await expect(
			_setPersonAccess(admin, {
				personId: "seed-person-mike",
				role: "leader",
				grants: { ...NONE, groups: "view" },
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});
});
