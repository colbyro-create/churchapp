// Denial + validation for household actions (no database needed: the
// permission check and Zod run before any query).
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppRole, AppUser } from "@/lib/auth/get-current-user";
import {
	_addHouseholdMember,
	_createHousehold,
	_removeHouseholdMember,
	_renameHousehold,
	_setHouseholdRole,
} from "../actions";

function user(role: AppRole, grants?: AppUser["grants"]): AppUser {
	return {
		id: `u-${role}`,
		clerkId: null,
		role,
		firstName: "T",
		lastName: role,
		email: `${role}@t.local`,
		campusId: "c",
		personId: `p-${role}`,
		grants,
	};
}

const calls = [
	["create", (u: AppUser) => _createHousehold(u, { personId: "x" })],
	[
		"rename",
		(u: AppUser) => _renameHousehold(u, { householdId: "h", name: "N" }),
	],
	[
		"add",
		(u: AppUser) =>
			_addHouseholdMember(u, {
				householdId: "h",
				personId: "x",
				role: "adult",
			}),
	],
	[
		"role",
		(u: AppUser) =>
			_setHouseholdRole(u, { householdId: "h", personId: "x", role: "child" }),
	],
	[
		"remove",
		(u: AppUser) =>
			_removeHouseholdMember(u, { householdId: "h", personId: "x" }),
	],
] as const;

describe("household actions — denied without household.manage", () => {
	const denied: AppUser[] = [
		user("member"),
		user("volunteer", { people: "manage" }),
		user("leader"),
		user("leader", { people: "view" }),
	];
	for (const u of denied) {
		for (const [name, call] of calls) {
			it(`${u.role} ${JSON.stringify(u.grants ?? {})} → ${name} forbidden`, async () => {
				await expect(call(u)).rejects.toThrow(ForbiddenError);
			});
		}
	}
});

describe("household actions — validation", () => {
	it("rejects an unknown role", async () => {
		await expect(
			_addHouseholdMember(user("admin"), {
				householdId: "h",
				personId: "x",
				role: "boss",
			}),
		).rejects.toThrow(ZodError);
	});
	it("rejects a blank name", async () => {
		await expect(
			_renameHousehold(user("admin"), { householdId: "h", name: "  " }),
		).rejects.toThrow(ZodError);
	});
});
