// Permission + validation tests for plan-item actions.
//
// Same pattern as the other modules: denial and validation tests avoid DB
// hits because permission/Zod throw before Prisma runs. Allow-path +
// reorder-swap tests deferred to integration infra.

import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppRole, AppUser } from "@/lib/auth/get-current-user";
import {
	_addPlanItem,
	_removePlanItem,
	_reorderPlanItem,
	_updatePlanItem,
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

const VALID_ADD = {
	planId: "seed-plan-sunday",
	itemType: "song",
	title: "Great Are You Lord",
	notes: null,
	durationSeconds: 240,
	refScripture: null,
	refSongId: null,
};

const VALID_UPDATE = {
	id: "seed-item-opening",
	itemType: "song",
	title: "Great Are You Lord",
	notes: null,
	durationSeconds: 240,
	refScripture: null,
	refSongId: null,
};

// ─── Denial ─────────────────────────────────────────────────────────────────

describe("plan-item actions — denial (no DB hit)", () => {
	const member = fixtureUser("member");

	it("_addPlanItem → ForbiddenError for member", async () => {
		await expect(_addPlanItem(member, VALID_ADD)).rejects.toThrow(
			ForbiddenError,
		);
	});

	it("_updatePlanItem → ForbiddenError for member", async () => {
		await expect(_updatePlanItem(member, VALID_UPDATE)).rejects.toThrow(
			ForbiddenError,
		);
	});

	it("_removePlanItem → ForbiddenError for member", async () => {
		await expect(
			_removePlanItem(member, { id: "seed-item-opening" }),
		).rejects.toThrow(ForbiddenError);
	});

	it("_reorderPlanItem → ForbiddenError for member", async () => {
		await expect(
			_reorderPlanItem(member, {
				id: "seed-item-opening",
				direction: "up",
			}),
		).rejects.toThrow(ForbiddenError);
	});
});

// ─── Validation ─────────────────────────────────────────────────────────────

describe("plan-item actions — validation (admin, no DB hit)", () => {
	const admin = fixtureUser("admin");

	describe("_addPlanItem", () => {
		it("rejects empty title", async () => {
			await expect(
				_addPlanItem(admin, { ...VALID_ADD, title: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects missing planId", async () => {
			await expect(
				_addPlanItem(admin, { ...VALID_ADD, planId: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects unknown item type", async () => {
			await expect(
				_addPlanItem(admin, { ...VALID_ADD, itemType: "hymn" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects negative duration", async () => {
			await expect(
				_addPlanItem(admin, { ...VALID_ADD, durationSeconds: -10 }),
			).rejects.toThrow(ZodError);
		});

		it("rejects duration above one day", async () => {
			await expect(
				_addPlanItem(admin, { ...VALID_ADD, durationSeconds: 100_000 }),
			).rejects.toThrow(ZodError);
		});
	});

	describe("_updatePlanItem", () => {
		it("rejects missing id", async () => {
			await expect(
				_updatePlanItem(admin, { ...VALID_UPDATE, id: "" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects empty title", async () => {
			await expect(
				_updatePlanItem(admin, { ...VALID_UPDATE, title: "" }),
			).rejects.toThrow(ZodError);
		});
	});

	describe("_removePlanItem", () => {
		it("rejects missing id", async () => {
			await expect(_removePlanItem(admin, {})).rejects.toThrow(ZodError);
		});
	});

	describe("_reorderPlanItem", () => {
		it("rejects missing id", async () => {
			await expect(
				_reorderPlanItem(admin, { id: "", direction: "up" }),
			).rejects.toThrow(ZodError);
		});

		it("rejects invalid direction", async () => {
			await expect(
				_reorderPlanItem(admin, {
					id: "seed-item-opening",
					direction: "left",
				}),
			).rejects.toThrow(ZodError);
		});
	});
});
