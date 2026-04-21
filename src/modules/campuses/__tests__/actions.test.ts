// Permission + validation tests for campus actions.
//
// These exercise the internal `_verbNoun(user, input)` helpers. For denial
// tests we don't need a DB: `requirePermission` throws before any Prisma
// call. For bad-input tests we don't need a DB either: Zod throws before
// any Prisma call.
//
// Allow-path tests (success cases where the action writes to the DB) are
// deferred until we stand up integration-test infrastructure — see
// docs/06 § Testing strategy § Integration tests.

import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppRole, AppUser } from "@/lib/auth/get-current-user";
import {
	_setDefaultCampus,
	_toggleCampusActive,
	_updateCampus,
} from "../actions";

function fixtureUser(role: AppRole): AppUser {
	return {
		id: `user-${role}`,
		clerkId: null,
		role,
		firstName: "Test",
		lastName: role,
		email: `${role}@test.local`,
		campusId: null,
		personId: `person-${role}`,
	};
}

const VALID_UPDATE = {
	id: "seed-campus-main",
	name: "Main Campus",
	slug: "main",
	timezone: "America/Chicago",
	address: null,
};

// ─── Denial tests (no DB hit — requirePermission throws first) ──────────────

describe("campus actions — denial", () => {
	for (const role of ["planner", "member"] as const) {
		describe(role, () => {
			it("_updateCampus throws ForbiddenError", async () => {
				await expect(
					_updateCampus(fixtureUser(role), VALID_UPDATE),
				).rejects.toThrow(ForbiddenError);
			});

			it("_setDefaultCampus throws ForbiddenError", async () => {
				await expect(
					_setDefaultCampus(fixtureUser(role), { id: "seed-campus-main" }),
				).rejects.toThrow(ForbiddenError);
			});

			it("_toggleCampusActive throws ForbiddenError", async () => {
				await expect(
					_toggleCampusActive(fixtureUser(role), {
						id: "seed-campus-main",
						isActive: false,
					}),
				).rejects.toThrow(ForbiddenError);
			});
		});
	}
});

// ─── Validation tests (no DB hit — Zod throws first) ────────────────────────

describe("campus actions — validation (admin, bad input)", () => {
	const admin = fixtureUser("admin");

	it("rejects empty name on _updateCampus", async () => {
		await expect(
			_updateCampus(admin, { ...VALID_UPDATE, name: "" }),
		).rejects.toThrow(ZodError);
	});

	it("rejects uppercase slug on _updateCampus", async () => {
		await expect(
			_updateCampus(admin, { ...VALID_UPDATE, slug: "Main-Campus" }),
		).rejects.toThrow(ZodError);
	});

	it("rejects leading/trailing-hyphen slug on _updateCampus", async () => {
		await expect(
			_updateCampus(admin, { ...VALID_UPDATE, slug: "-main" }),
		).rejects.toThrow(ZodError);
		await expect(
			_updateCampus(admin, { ...VALID_UPDATE, slug: "main-" }),
		).rejects.toThrow(ZodError);
	});

	it("rejects missing id on _setDefaultCampus", async () => {
		await expect(_setDefaultCampus(admin, {})).rejects.toThrow(ZodError);
	});

	it("rejects non-boolean isActive on _toggleCampusActive", async () => {
		await expect(
			_toggleCampusActive(admin, { id: "x", isActive: "yes" }),
		).rejects.toThrow(ZodError);
	});
});
