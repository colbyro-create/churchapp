// Unit tests for identity actions — denial + validation only (no DB).

import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppRole, AppUser } from "@/lib/auth/get-current-user";
import { _updateUserRole } from "../actions";

function fixtureUser(role: AppRole): AppUser {
	return {
		id: `user-${role}`,
		clerkId: null,
		role,
		firstName: "Test",
		lastName: role,
		email: `${role}@test.local`,
		campusId: "seed-campus-main",
		personId: `person-${role}`,
	};
}

describe("_updateUserRole — denial (no DB hit)", () => {
	for (const role of ["planner", "member"] as const) {
		it(`${role} → ForbiddenError`, async () => {
			await expect(
				_updateUserRole(fixtureUser(role), {
					userId: "seed-user-member",
					newRole: "planner",
				}),
			).rejects.toThrow(ForbiddenError);
		});
	}
});

describe("_updateUserRole — validation (admin, no DB hit)", () => {
	const admin = fixtureUser("admin");

	it("rejects empty userId", async () => {
		await expect(
			_updateUserRole(admin, { userId: "", newRole: "planner" }),
		).rejects.toThrow(ZodError);
	});

	it("rejects unknown role", async () => {
		await expect(
			_updateUserRole(admin, {
				userId: "seed-user-member",
				newRole: "superuser",
			}),
		).rejects.toThrow(ZodError);
	});

	it("rejects self-targeting (ValidationError shape)", async () => {
		// userId matches the admin fixture's id — should throw ValidationError
		// before any DB call.
		await expect(
			_updateUserRole(admin, { userId: admin.id, newRole: "planner" }),
		).rejects.toMatchObject({ code: "VALIDATION" });
	});
});
