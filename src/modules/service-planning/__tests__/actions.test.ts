// Permission + validation tests for service-planning actions.
//
// Same pattern as campuses/people: denial and validation tests avoid DB
// hits (permission / Zod throws run first). Allow-path tests deferred
// to integration infra.

import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppRole, AppUser } from "@/lib/auth/get-current-user";
import { _createService, _softDeleteService, _updateService } from "../actions";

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

const VALID_CREATE = {
	name: "Sunday AM",
	campusId: "seed-campus-main",
	location: "Sanctuary",
	startsAt: "2026-04-26T10:00",
	endsAt: "2026-04-26T11:30",
	notes: null,
};

const VALID_UPDATE = {
	id: "seed-plan-sunday",
	name: "Sunday AM",
	campusId: "seed-campus-main",
	location: "Sanctuary",
	startsAt: "2026-04-26T10:00",
	endsAt: null,
	notes: "Updated notes",
	status: "scheduled" as const,
};

// ─── Denial ─────────────────────────────────────────────────────────────────

describe("service-planning actions — denial (no DB hit)", () => {
	describe("_createService", () => {
		it("member → ForbiddenError", async () => {
			await expect(
				_createService(fixtureUser("member"), VALID_CREATE),
			).rejects.toThrow(ForbiddenError);
		});
	});

	describe("_updateService", () => {
		it("member → ForbiddenError", async () => {
			await expect(
				_updateService(fixtureUser("member"), VALID_UPDATE),
			).rejects.toThrow(ForbiddenError);
		});
	});

	describe("_softDeleteService", () => {
		for (const role of ["planner", "member"] as const) {
			it(`${role} → ForbiddenError`, async () => {
				await expect(
					_softDeleteService(fixtureUser(role), {
						id: "seed-plan-sunday",
					}),
				).rejects.toThrow(ForbiddenError);
			});
		}
	});
});

// ─── Validation ─────────────────────────────────────────────────────────────

describe("service-planning actions — validation (admin, no DB hit)", () => {
	const admin = fixtureUser("admin");

	describe("_createService", () => {
		it("rejects empty name", async () => {
			await expect(
				_createService(admin, { ...VALID_CREATE, name: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects missing campusId", async () => {
			await expect(
				_createService(admin, { ...VALID_CREATE, campusId: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects malformed datetime-local input", async () => {
			await expect(
				_createService(admin, {
					...VALID_CREATE,
					startsAt: "2026-04-26 10:00",
				}),
			).rejects.toThrow(ZodError);
			await expect(
				_createService(admin, {
					...VALID_CREATE,
					startsAt: "not-a-date",
				}),
			).rejects.toThrow(ZodError);
		});
	});

	describe("_updateService", () => {
		it("rejects missing id", async () => {
			await expect(
				_updateService(admin, { ...VALID_UPDATE, id: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects invalid status enum", async () => {
			await expect(
				_updateService(admin, {
					...VALID_UPDATE,
					status: "archived" as unknown as "draft",
				}),
			).rejects.toThrow(ZodError);
		});
	});

	describe("_softDeleteService", () => {
		it("rejects missing id", async () => {
			await expect(_softDeleteService(admin, {})).rejects.toThrow(ZodError);
		});
	});
});
