// Exhaustive permission-matrix test.
//
// This test is the wall around the authorization model. If a new permission
// is added without a matching row here, the test breaks (the type coverage
// of PERMISSIONS catches it at compile time; the role loop catches missing
// matrix entries at runtime).
//
// Runtime: pure node, no DB, no Prisma. Permission checks are pure logic.

import { describe, expect, it } from "vitest";
import type { AppRole, AppUser } from "./get-current-user";
import {
	type AssignmentResource,
	can,
	ForbiddenError,
	type Permission,
	type PersonResource,
	type PlanResource,
	requirePermission,
} from "./permissions";

// ─── Fixtures ───────────────────────────────────────────────────────────────

function fixtureUser(role: AppRole, overrides: Partial<AppUser> = {}): AppUser {
	return {
		id: `user-${role}`,
		clerkId: null,
		role,
		firstName: "Test",
		lastName: role,
		email: `${role}@test.local`,
		campusId: "campus-main",
		personId: `person-${role}`,
		...overrides,
	};
}

// ─── Expected matrix ────────────────────────────────────────────────────────
// "scoped" = the check depends on a resource; covered in a dedicated describe
// block below. Non-scoped entries are booleans — comprehensively asserted by
// the parametrized loop.

type Expected = boolean | "scoped";

const EXPECTED: Record<AppRole, Record<Permission, Expected>> = {
	admin: {
		"people.read": true,
		"people.create": true,
		"people.update": true,
		"people.delete": true,
		"household.read": true,
		"household.manage": true,
		"campus.read": true,
		"campus.manage": true,
		"event.read": true,
		"event.create": true,
		"event.update": true,
		"event.delete": true,
		"serviceplan.read": true,
		"serviceplan.create": true,
		"serviceplan.update": true,
		"serviceplan.delete": true,
		"serviceplan.assign": true,
		"assignment.respond": true,
		"user.role_change": true,
		"audit.read": true,
		"account.password_change": true,
		"dashboard.leader_cards": true,
	},
	planner: {
		"people.read": true,
		"people.create": true,
		"people.update": true,
		"people.delete": false,
		"household.read": true,
		"household.manage": true,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": true,
		"event.update": true,
		"event.delete": false,
		"serviceplan.read": true,
		"serviceplan.create": true,
		"serviceplan.update": true,
		"serviceplan.delete": false,
		"serviceplan.assign": true,
		"assignment.respond": true,
		"user.role_change": false,
		"audit.read": false,
		"account.password_change": true,
		"dashboard.leader_cards": true,
	},
	member: {
		"people.read": true,
		"people.create": false,
		"people.update": "scoped",
		"people.delete": false,
		"household.read": true,
		"household.manage": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": false,
		"event.update": false,
		"event.delete": false,
		"serviceplan.read": "scoped",
		"serviceplan.create": false,
		"serviceplan.update": false,
		"serviceplan.delete": false,
		"serviceplan.assign": false,
		"assignment.respond": "scoped",
		"user.role_change": false,
		"audit.read": false,
		"account.password_change": true,
		"dashboard.leader_cards": false,
	},
};

const ROLES: readonly AppRole[] = ["admin", "planner", "member"];

// ─── Parametrized matrix (non-scoped cells) ─────────────────────────────────

describe("permission matrix — non-scoped cells", () => {
	for (const role of ROLES) {
		describe(role, () => {
			for (const [permission, expected] of Object.entries(EXPECTED[role]) as [
				Permission,
				Expected,
			][]) {
				if (expected === "scoped") continue;
				it(`${expected ? "allows" : "denies"} ${permission}`, () => {
					expect(can(fixtureUser(role), permission)).toBe(expected);
				});
			}
		});
	}
});

// ─── Resource-scoped cells ──────────────────────────────────────────────────

describe("member people.update (own-person scoped)", () => {
	const member = fixtureUser("member", { id: "user-member" });

	it("allows editing a Person linked to the member's user", () => {
		const resource: PersonResource = {
			id: "person-member",
			userId: "user-member",
		};
		expect(can(member, "people.update", resource)).toBe(true);
	});

	it("denies editing a Person linked to a different user", () => {
		const resource: PersonResource = {
			id: "person-other",
			userId: "user-other",
		};
		expect(can(member, "people.update", resource)).toBe(false);
	});

	it("denies editing an unlinked Person (userId null)", () => {
		const resource: PersonResource = { id: "person-x", userId: null };
		expect(can(member, "people.update", resource)).toBe(false);
	});

	it("denies when no resource is provided", () => {
		expect(can(member, "people.update")).toBe(false);
	});
});

describe("member serviceplan.read (assigned scoped)", () => {
	const member = fixtureUser("member", { personId: "person-member" });

	it("allows reading a plan the member is assigned to", () => {
		const resource: PlanResource = {
			id: "plan-1",
			assignedPersonIds: ["person-member", "person-other"],
		};
		expect(can(member, "serviceplan.read", resource)).toBe(true);
	});

	it("denies reading a plan the member is not assigned to", () => {
		const resource: PlanResource = {
			id: "plan-2",
			assignedPersonIds: ["person-other"],
		};
		expect(can(member, "serviceplan.read", resource)).toBe(false);
	});

	it("denies when the member has no linked Person (personId null)", () => {
		const detached = fixtureUser("member", { personId: null });
		const resource: PlanResource = {
			id: "plan-1",
			assignedPersonIds: ["person-member"],
		};
		expect(can(detached, "serviceplan.read", resource)).toBe(false);
	});

	it("denies when no resource is provided", () => {
		expect(can(member, "serviceplan.read")).toBe(false);
	});
});

describe("member assignment.respond (own-assignment scoped)", () => {
	const member = fixtureUser("member", { personId: "person-member" });

	it("allows responding to member's own assignment", () => {
		const resource: AssignmentResource = { personId: "person-member" };
		expect(can(member, "assignment.respond", resource)).toBe(true);
	});

	it("denies responding to someone else's assignment", () => {
		const resource: AssignmentResource = { personId: "person-other" };
		expect(can(member, "assignment.respond", resource)).toBe(false);
	});

	it("denies when member has no linked Person", () => {
		const detached = fixtureUser("member", { personId: null });
		const resource: AssignmentResource = { personId: "person-anyone" };
		expect(can(detached, "assignment.respond", resource)).toBe(false);
	});

	it("denies when no resource is provided", () => {
		expect(can(member, "assignment.respond")).toBe(false);
	});
});

// ─── requirePermission throws as expected ───────────────────────────────────

describe("requirePermission", () => {
	it("throws ForbiddenError when denied", () => {
		const member = fixtureUser("member");
		expect(() => requirePermission(member, "people.delete")).toThrow(
			ForbiddenError,
		);
	});

	it("includes the permission name on the thrown error", () => {
		const member = fixtureUser("member");
		try {
			requirePermission(member, "user.role_change");
			expect.unreachable("requirePermission should have thrown");
		} catch (err) {
			expect(err).toBeInstanceOf(ForbiddenError);
			expect((err as ForbiddenError).permission).toBe("user.role_change");
			expect((err as ForbiddenError).code).toBe("FORBIDDEN");
		}
	});

	it("does not throw when allowed (non-scoped)", () => {
		const admin = fixtureUser("admin");
		expect(() => requirePermission(admin, "people.delete")).not.toThrow();
	});

	it("does not throw when allowed (scoped, resource passes)", () => {
		const member = fixtureUser("member", { personId: "person-member" });
		expect(() =>
			requirePermission(member, "assignment.respond", {
				personId: "person-member",
			}),
		).not.toThrow();
	});

	it("throws when allowed-in-matrix but scoped and resource mismatches", () => {
		const member = fixtureUser("member", { personId: "person-member" });
		expect(() =>
			requirePermission(member, "assignment.respond", {
				personId: "someone-else",
			}),
		).toThrow(ForbiddenError);
	});
});
