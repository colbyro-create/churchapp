// Permission + validation tests for assignment actions.
//
// As with the other modules, denial and validation cases that run before any
// DB call are covered here. `_respondToAssignment`'s resource-scoped denial
// (member on someone else's assignment) is deferred to integration tests
// because the permission check runs *after* a DB load for the assignment's
// personId — the `isOwnAssignment` predicate itself is exhaustively covered
// in src/lib/auth/permissions.test.ts.

import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppRole, AppUser } from "@/lib/auth/get-current-user";
import {
	_assignPerson,
	_respondToAssignment,
	_unassignPerson,
} from "../actions";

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

const VALID_ASSIGN = {
	planId: "seed-plan-sunday",
	teamPositionId: "seed-position-vocalist",
	personId: "seed-person-member",
};

// ─── Denial ─────────────────────────────────────────────────────────────────

describe("assignment actions — denial (no DB hit)", () => {
	const member = fixtureUser("member");

	it("_assignPerson → ForbiddenError for member", async () => {
		await expect(_assignPerson(member, VALID_ASSIGN)).rejects.toThrow(
			ForbiddenError,
		);
	});

	it("_unassignPerson → ForbiddenError for member", async () => {
		await expect(
			_unassignPerson(member, { id: "seed-assignment-vocalist" }),
		).rejects.toThrow(ForbiddenError);
	});

	// _respondToAssignment: denial for non-owner requires DB lookup before the
	// permission check (we need the assignment's personId to evaluate
	// isOwnAssignment). Covered at the predicate level in permissions.test.ts.
});

// ─── Validation ─────────────────────────────────────────────────────────────

describe("assignment actions — validation (no DB hit)", () => {
	const admin = fixtureUser("admin");

	describe("_assignPerson", () => {
		it("rejects empty planId", async () => {
			await expect(
				_assignPerson(admin, { ...VALID_ASSIGN, planId: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects empty teamPositionId", async () => {
			await expect(
				_assignPerson(admin, { ...VALID_ASSIGN, teamPositionId: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects empty personId", async () => {
			await expect(
				_assignPerson(admin, { ...VALID_ASSIGN, personId: "" }),
			).rejects.toThrow(ZodError);
		});
	});

	describe("_unassignPerson", () => {
		it("rejects empty id", async () => {
			await expect(_unassignPerson(admin, { id: "" })).rejects.toThrow(
				ZodError,
			);
		});

		it("rejects missing id", async () => {
			await expect(_unassignPerson(admin, {})).rejects.toThrow(ZodError);
		});
	});

	describe("_respondToAssignment", () => {
		it("rejects empty assignmentId", async () => {
			await expect(
				_respondToAssignment(admin, {
					assignmentId: "",
					response: "confirmed",
				}),
			).rejects.toThrow(ZodError);
		});

		it("rejects invalid response value", async () => {
			await expect(
				_respondToAssignment(admin, {
					assignmentId: "seed-assignment-vocalist",
					response: "maybe",
				}),
			).rejects.toThrow(ZodError);
		});
	});
});
