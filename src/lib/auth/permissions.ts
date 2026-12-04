// Permission matrix + helpers.
//
// Source of truth for the policy: docs/04-permissions-and-roles.md.
// This file is where that policy becomes code. When you add a permission,
// add it here AND add rows to the matrix for every role AND add a test row
// in permissions.test.ts.
//
// Usage:
//   requirePermission(user, "serviceplan.read", plan);   // throws ForbiddenError
//   can(user, "audit.read");                              // boolean, for UI
//
// Why a flat matrix over policy classes: readable, testable, small. See
// docs/04 § "Why a matrix, not a decorator / policy-class-per-entity".

import { ForbiddenError } from "./errors";
import type { AppRole, AppUser } from "./get-current-user";

// ─── Permissions ────────────────────────────────────────────────────────────

export type Permission =
	| "people.read"
	| "people.create"
	| "people.update"
	| "people.delete"
	| "household.read"
	| "household.manage"
	| "campus.read"
	| "campus.manage"
	| "event.read"
	| "event.create"
	| "event.update"
	| "event.delete"
	| "serviceplan.read"
	| "serviceplan.create"
	| "serviceplan.update"
	| "serviceplan.delete"
	| "serviceplan.assign"
	| "assignment.respond"
	| "user.role_change"
	| "audit.read"
	/** Change your OWN sign-in password (self-service; no resource). */
	| "account.password_change"
	/** See leader dashboard cards: birthdays, new profiles, plans forecast. */
	| "dashboard.leader_cards";

// ─── Resource shapes (only the fields predicates actually read) ─────────────

/** Shape required to evaluate resource-scoped `people.update` (member → own). */
export type PersonResource = { id: string; userId: string | null };

/** Shape required to evaluate resource-scoped `serviceplan.read` (member → assigned). */
export type PlanResource = {
	id: string;
	assignedPersonIds: ReadonlyArray<string>;
};

/** Shape required to evaluate resource-scoped `assignment.respond` (member → own). */
export type AssignmentResource = { personId: string };

// ─── Matrix ─────────────────────────────────────────────────────────────────

type ResourcePredicate = (user: AppUser, resource: unknown) => boolean;
type MatrixEntry = boolean | ResourcePredicate;

const isOwnPerson: ResourcePredicate = (user, resource) => {
	const r = resource as PersonResource | undefined;
	if (!r) return false;
	return r.userId !== null && r.userId === user.id;
};

const isAssignedToPlan: ResourcePredicate = (user, resource) => {
	const r = resource as PlanResource | undefined;
	if (!r || user.personId === null) return false;
	return r.assignedPersonIds.includes(user.personId);
};

const isOwnAssignment: ResourcePredicate = (user, resource) => {
	const r = resource as AssignmentResource | undefined;
	if (!r || user.personId === null) return false;
	return r.personId === user.personId;
};

const matrix: Record<AppRole, Record<Permission, MatrixEntry>> = {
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
		"people.update": isOwnPerson,
		"people.delete": false,
		"household.read": true,
		"household.manage": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": false,
		"event.update": false,
		"event.delete": false,
		"serviceplan.read": isAssignedToPlan,
		"serviceplan.create": false,
		"serviceplan.update": false,
		"serviceplan.delete": false,
		"serviceplan.assign": false,
		"assignment.respond": isOwnAssignment,
		"user.role_change": false,
		"audit.read": false,
		"account.password_change": true,
		"dashboard.leader_cards": false,
	},
};

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Pure predicate. Use from UI code to hide/show controls.
 *
 * For resource-scoped permissions (e.g., `people.update` by a member), pass
 * the resource as the third argument. Calling without a resource for a
 * scoped permission returns `false` — scoped permissions require a resource.
 */
export function can(
	user: AppUser,
	permission: Permission,
	resource?: unknown,
): boolean {
	const entry = matrix[user.role][permission];
	if (typeof entry === "boolean") return entry;
	return entry(user, resource);
}

/**
 * Throwing wrapper. Call at the top of every server action and every
 * user-scoped query. Throws `ForbiddenError` on denial.
 */
export function requirePermission(
	user: AppUser,
	permission: Permission,
	resource?: unknown,
): void {
	if (!can(user, permission, resource)) {
		throw new ForbiddenError(permission);
	}
}

// Re-export for convenience; callers often catch this next to `requirePermission`.
export { ForbiddenError } from "./errors";
