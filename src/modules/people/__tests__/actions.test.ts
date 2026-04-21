// Permission + validation tests for people actions.
//
// Same shape as src/modules/campuses/__tests__/actions.test.ts:
//   • Denial: exercise role-based denials that don't require DB access
//     (permission check runs before any Prisma call).
//   • Validation: exercise Zod rejections that don't require DB access
//     (Zod parses before any Prisma call).
//
// NOT covered here:
//   • `_updatePerson` denial: its permission check runs AFTER a DB load
//     (needs the target Person's userId for the member-scoped check), so
//     testing denial requires integration-test infrastructure.
//   • Allow-path (successful write) tests: need a real DB.
// Both are deferred to integration tests. The resource-scoped predicate
// itself (`isOwnPerson`) is already covered exhaustively in
// src/lib/auth/permissions.test.ts.

import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppRole, AppUser } from "@/lib/auth/get-current-user";
import { _createPerson, _softDeletePerson, _updatePerson } from "../actions";

function fixtureUser(role: AppRole): AppUser {
	return {
		id: `user-${role}`,
		clerkId: null,
		role,
		firstName: "Test",
		lastName: role,
		email: `${role}@test.local`,
		campusId: "campus-main",
		personId: `person-${role}`,
	};
}

const VALID_CREATE = {
	firstName: "Ada",
	lastName: "Lovelace",
	email: "ada@example.com",
	phone: "555-0100",
	campusId: "seed-campus-main",
	birthdate: "1815-12-10",
};

const VALID_UPDATE = {
	id: "seed-person-member",
	firstName: "Ada",
	lastName: "Lovelace",
	email: "ada@example.com",
	phone: "555-0100",
	campusId: "seed-campus-main",
	birthdate: null,
};

// ─── Denial ─────────────────────────────────────────────────────────────────

describe("people actions — denial (no DB hit)", () => {
	describe("_createPerson", () => {
		it("member → ForbiddenError", async () => {
			await expect(
				_createPerson(fixtureUser("member"), VALID_CREATE),
			).rejects.toThrow(ForbiddenError);
		});
	});

	describe("_softDeletePerson", () => {
		for (const role of ["planner", "member"] as const) {
			it(`${role} → ForbiddenError`, async () => {
				await expect(
					_softDeletePerson(fixtureUser(role), { id: "seed-person-member" }),
				).rejects.toThrow(ForbiddenError);
			});
		}
	});
});

// ─── Validation ─────────────────────────────────────────────────────────────

describe("people actions — validation (admin, bad input, no DB hit)", () => {
	const admin = fixtureUser("admin");

	describe("_createPerson", () => {
		it("rejects empty firstName", async () => {
			await expect(
				_createPerson(admin, { ...VALID_CREATE, firstName: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects empty lastName", async () => {
			await expect(
				_createPerson(admin, { ...VALID_CREATE, lastName: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects missing campusId", async () => {
			await expect(
				_createPerson(admin, { ...VALID_CREATE, campusId: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects invalid email format", async () => {
			await expect(
				_createPerson(admin, { ...VALID_CREATE, email: "not-an-email" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects non-ISO birthdate", async () => {
			await expect(
				_createPerson(admin, { ...VALID_CREATE, birthdate: "12/10/1815" }),
			).rejects.toThrow(ZodError);
		});
	});

	describe("_updatePerson", () => {
		it("rejects missing id", async () => {
			await expect(
				_updatePerson(admin, { ...VALID_UPDATE, id: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects empty firstName", async () => {
			await expect(
				_updatePerson(admin, { ...VALID_UPDATE, firstName: "" }),
			).rejects.toThrow(ZodError);
		});
	});

	describe("_softDeletePerson", () => {
		it("rejects missing id", async () => {
			await expect(_softDeletePerson(admin, {})).rejects.toThrow(ZodError);
		});
	});
});
