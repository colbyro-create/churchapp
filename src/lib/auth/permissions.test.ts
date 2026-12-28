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
	ASSISTANT_BLOCKED,
	type AssignmentResource,
	can,
	ForbiddenError,
	type HeadcountResource,
	type HouseholdFamilyResource,
	type Permission,
	type PersonReadResource,
	type PersonResource,
	type PlanResource,
	requirePermission,
	type TeamLeadResource,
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
		"people.read_minors": true,
		"people.create": true,
		"people.update": true,
		"people.delete": true,
		"people.import": true,
		"people.export": true,
		"people.stats": true,
		"tags.read": true,
		"tags.apply": true,
		"tags.manage": true,
		"lists.read": true,
		"lists.manage": true,
		"lists.manage_any": true,
		"fields.manage": true,
		"household.read": true,
		"household.manage": true,
		"household.family_edit": true,
		"notes.staff": true,
		"notes.leaders": true,
		"notes.delete_any": true,
		"campus.read": true,
		"campus.manage": true,
		"event.read": true,
		"event.create": true,
		"event.update": true,
		"event.delete": true,
		"calendar.view": true,
		"calendar.manage": true,
		"calendar.require_approval": true,
		"calendar.publish": true,
		"event.approve": true,
		"registration.view": true,
		"registration.edit": true,
		"registration.manage": true,
		"registration.payments": true,
		"registration.signup": "scoped",
		"group.view": true,
		"group.edit": true,
		"group.manage": true,
		"group.lead": true,
		"group.roster": true,
		"group.join": "scoped",
		"group.chat_oversee": true,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": false,
		"assistant.connect": true,
		"people.create_self": "scoped",
		"household.start": "scoped",
		"household.join": "scoped",
		"household.find": "scoped",
		"household.requests": true,
		"people.merge": true,
		"team.manage": true,
		"servicetype.manage": true,
		"blockout.edit": true,
		"assignment.claim": "scoped",
		"forms.manage": true,
		"forms.submissions": true,
		"workflow.manage": true,
		"workflow.work": true,
		"email.send": true,
		"email.greetings": true,
		"attendance.view": true,
		"attendance.count": true,
		"attendance.manage": true,
		"checkin.run": true,
		"checkin.precheck": "scoped",
		"medical.read": true,
		"medical.edit": true,
		"team.lead": true,
		"serve.self": "scoped",
		"prayer.submit": true,
		"prayer.manage": true,
		"home.manage": true,
		"pages.manage": true,
		"views.read": true,
		"present.view": true,
		"present.edit": true,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": true,
		"messages.send": true,
		"prayer.read": true,
		"facility.review": true,
		"notifications.setup": true,
		"serviceplan.read": true,
		"serviceplan.create": true,
		"serviceplan.update": true,
		"serviceplan.edit_order": true,
		"serviceplan.delete": true,
		"serviceplan.assign": true,
		"assignment.respond": true,
		"user.role_change": true,
		"user.invite": true,
		"audit.read": true,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": true,
	},
	staff: {
		"people.read": true,
		"people.read_minors": true,
		"people.create": true,
		"people.update": true,
		"people.delete": false,
		"people.import": true,
		"people.export": false,
		"people.stats": true,
		"tags.read": true,
		"tags.apply": true,
		"tags.manage": true,
		"lists.read": true,
		"lists.manage": true,
		"lists.manage_any": true,
		"fields.manage": true,
		"household.read": true,
		"household.manage": true,
		"household.family_edit": true,
		"notes.staff": true,
		"notes.leaders": true,
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": true,
		"event.update": true,
		"event.delete": true,
		"calendar.view": true,
		"calendar.manage": true,
		"calendar.require_approval": false,
		"calendar.publish": true,
		"event.approve": true,
		"registration.view": true,
		"registration.edit": true,
		"registration.manage": true,
		"registration.payments": true,
		"registration.signup": "scoped",
		"group.view": true,
		"group.edit": true,
		"group.manage": true,
		"group.lead": true,
		"group.roster": true,
		"group.join": "scoped",
		"group.chat_oversee": true,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": false,
		"assistant.connect": true,
		"people.create_self": "scoped",
		"household.start": "scoped",
		"household.join": "scoped",
		"household.find": "scoped",
		"household.requests": true,
		"people.merge": true,
		"team.manage": true,
		"servicetype.manage": true,
		"blockout.edit": true,
		"assignment.claim": "scoped",
		"forms.manage": true,
		"forms.submissions": true,
		"workflow.manage": true,
		"workflow.work": true,
		"email.send": true,
		"email.greetings": true,
		"attendance.view": true,
		"attendance.count": true,
		"attendance.manage": true,
		"checkin.run": true,
		"checkin.precheck": "scoped",
		"medical.read": true,
		"medical.edit": true,
		"team.lead": true,
		"serve.self": "scoped",
		"prayer.submit": true,
		"prayer.manage": true,
		"home.manage": false,
		"pages.manage": true,
		"views.read": true,
		"present.view": true,
		"present.edit": true,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": true,
		"messages.send": true,
		"prayer.read": true,
		"facility.review": true,
		"notifications.setup": false,
		"serviceplan.read": true,
		"serviceplan.create": true,
		"serviceplan.update": true,
		"serviceplan.edit_order": true,
		"serviceplan.delete": true,
		"serviceplan.assign": true,
		"assignment.respond": true,
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": true,
	},
	planner: {
		"people.read": true,
		"people.read_minors": false,
		"people.create": true,
		"people.update": true,
		"people.delete": false,
		"people.import": false,
		"people.export": false,
		"people.stats": true,
		"tags.read": true,
		"tags.apply": true,
		"tags.manage": false,
		"lists.read": true,
		"lists.manage": true,
		"lists.manage_any": false,
		"fields.manage": false,
		"household.read": true,
		"household.manage": true,
		"household.family_edit": true,
		"notes.staff": false,
		"notes.leaders": false,
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": true,
		"event.update": true,
		"event.delete": false,
		"calendar.view": true,
		"calendar.manage": false,
		"calendar.require_approval": false,
		"calendar.publish": false,
		"event.approve": false,
		"registration.view": false,
		"registration.edit": false,
		"registration.manage": false,
		"registration.payments": false,
		"registration.signup": "scoped",
		"group.view": false,
		"group.edit": false,
		"group.manage": false,
		"group.lead": "scoped",
		"group.roster": "scoped",
		"group.join": "scoped",
		"group.chat_oversee": false,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": true,
		"assistant.connect": false,
		"people.create_self": "scoped",
		"household.start": "scoped",
		"household.join": "scoped",
		"household.find": "scoped",
		"household.requests": false,
		"people.merge": false,
		"team.manage": false,
		"servicetype.manage": false,
		"blockout.edit": "scoped",
		"assignment.claim": "scoped",
		"forms.manage": false,
		"forms.submissions": false,
		"workflow.manage": false,
		"workflow.work": false,
		"email.send": false,
		"email.greetings": false,
		"attendance.view": false,
		"attendance.count": "scoped",
		"attendance.manage": false,
		"checkin.run": false,
		"checkin.precheck": "scoped",
		"medical.read": "scoped",
		"medical.edit": "scoped",
		"team.lead": true,
		"serve.self": "scoped",
		"prayer.submit": true,
		"prayer.manage": false,
		"home.manage": false,
		"pages.manage": false,
		"views.read": false,
		"present.view": false,
		"present.edit": false,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": false,
		"messages.send": false,
		"prayer.read": false,
		"facility.review": false,
		"notifications.setup": false,
		"serviceplan.read": true,
		"serviceplan.create": true,
		"serviceplan.update": true,
		"serviceplan.edit_order": true,
		"serviceplan.delete": false,
		"serviceplan.assign": true,
		"assignment.respond": true,
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": true,
	},
	leader: {
		"people.read": "scoped",
		"people.read_minors": false,
		"people.create": "scoped",
		"people.update": "scoped",
		"people.delete": false,
		"people.import": false,
		"people.export": false,
		"people.stats": "scoped",
		"tags.read": "scoped",
		"tags.apply": "scoped",
		"tags.manage": false,
		"lists.read": "scoped",
		"lists.manage": "scoped",
		"lists.manage_any": false,
		"fields.manage": false,
		"household.read": "scoped",
		"household.manage": "scoped",
		"household.family_edit": "scoped",
		"notes.staff": false,
		"notes.leaders": "scoped",
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": "scoped",
		"event.update": "scoped",
		"event.delete": "scoped",
		"calendar.view": "scoped",
		"calendar.manage": "scoped",
		"calendar.require_approval": false,
		"calendar.publish": false,
		"event.approve": "scoped",
		"registration.view": "scoped",
		"registration.edit": "scoped",
		"registration.manage": "scoped",
		"registration.payments": "scoped",
		"registration.signup": "scoped",
		"group.view": "scoped",
		"group.edit": "scoped",
		"group.manage": "scoped",
		"group.lead": "scoped",
		"group.roster": "scoped",
		"group.join": "scoped",
		"group.chat_oversee": false,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": true,
		"assistant.connect": false,
		"people.create_self": "scoped",
		"household.start": "scoped",
		"household.join": "scoped",
		"household.find": "scoped",
		"household.requests": false,
		"people.merge": false,
		"team.manage": "scoped",
		"servicetype.manage": "scoped",
		"blockout.edit": "scoped",
		"assignment.claim": "scoped",
		"forms.manage": false,
		"forms.submissions": false,
		"workflow.manage": false,
		"workflow.work": "scoped",
		"email.send": false,
		"email.greetings": false,
		"attendance.view": "scoped",
		"attendance.count": "scoped",
		"attendance.manage": "scoped",
		"checkin.run": "scoped",
		"checkin.precheck": "scoped",
		"medical.read": "scoped",
		"medical.edit": "scoped",
		"team.lead": "scoped",
		"serve.self": "scoped",
		"prayer.submit": true,
		"prayer.manage": "scoped",
		"home.manage": false,
		"pages.manage": false,
		"views.read": false,
		"present.view": false,
		"present.edit": false,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": false,
		"messages.send": false,
		"prayer.read": "scoped",
		"facility.review": "scoped",
		"notifications.setup": false,
		"serviceplan.read": "scoped",
		"serviceplan.create": "scoped",
		"serviceplan.update": "scoped",
		"serviceplan.edit_order": "scoped",
		"serviceplan.delete": "scoped",
		"serviceplan.assign": "scoped",
		"assignment.respond": "scoped",
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": true,
	},
	volunteer: {
		"people.read": "scoped",
		"people.read_minors": false,
		"people.create": false,
		"people.update": "scoped",
		"people.delete": false,
		"people.import": false,
		"people.export": false,
		"people.stats": false,
		"tags.read": "scoped",
		"tags.apply": false,
		"tags.manage": false,
		"lists.read": "scoped",
		"lists.manage": false,
		"lists.manage_any": false,
		"fields.manage": false,
		"household.read": "scoped",
		"household.manage": false,
		"household.family_edit": "scoped",
		"notes.staff": false,
		"notes.leaders": false,
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": false,
		"event.update": false,
		"event.delete": false,
		"calendar.view": "scoped",
		"calendar.manage": false,
		"calendar.require_approval": false,
		"calendar.publish": false,
		"event.approve": false,
		"registration.view": "scoped",
		"registration.edit": false,
		"registration.manage": false,
		"registration.payments": false,
		"registration.signup": "scoped",
		"group.view": "scoped",
		"group.edit": false,
		"group.manage": false,
		"group.lead": "scoped",
		"group.roster": "scoped",
		"group.join": "scoped",
		"group.chat_oversee": false,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": true,
		"assistant.connect": false,
		"people.create_self": "scoped",
		"household.start": "scoped",
		"household.join": "scoped",
		"household.find": "scoped",
		"household.requests": false,
		"people.merge": false,
		"team.manage": false,
		"servicetype.manage": false,
		"blockout.edit": "scoped",
		"assignment.claim": "scoped",
		"forms.manage": false,
		"forms.submissions": false,
		"workflow.manage": false,
		"workflow.work": false,
		"email.send": false,
		"email.greetings": false,
		"attendance.view": "scoped",
		"attendance.count": "scoped",
		"attendance.manage": false,
		"checkin.run": "scoped",
		"checkin.precheck": "scoped",
		"medical.read": "scoped",
		"medical.edit": "scoped",
		"team.lead": "scoped",
		"serve.self": "scoped",
		"prayer.submit": true,
		"prayer.manage": "scoped",
		"home.manage": false,
		"pages.manage": false,
		"views.read": false,
		"present.view": false,
		"present.edit": false,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": false,
		"messages.send": false,
		"prayer.read": "scoped",
		"facility.review": false,
		"notifications.setup": false,
		"serviceplan.read": "scoped",
		"serviceplan.create": false,
		"serviceplan.update": false,
		"serviceplan.edit_order": "scoped",
		"serviceplan.delete": false,
		"serviceplan.assign": false,
		"assignment.respond": "scoped",
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": false,
	},
	member: {
		"people.read": "scoped",
		"people.read_minors": false,
		"people.create": false,
		"people.update": "scoped",
		"people.delete": false,
		"people.import": false,
		"people.export": false,
		"people.stats": false,
		"tags.read": false,
		"tags.apply": false,
		"tags.manage": false,
		"lists.read": false,
		"lists.manage": false,
		"lists.manage_any": false,
		"fields.manage": false,
		"household.read": "scoped",
		"household.manage": false,
		"household.family_edit": "scoped",
		"notes.staff": false,
		"notes.leaders": false,
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": false,
		"event.update": false,
		"event.delete": false,
		"calendar.view": false,
		"calendar.manage": false,
		"calendar.require_approval": false,
		"calendar.publish": false,
		"event.approve": false,
		"registration.view": false,
		"registration.edit": false,
		"registration.manage": false,
		"registration.payments": false,
		"registration.signup": "scoped",
		"group.view": false,
		"group.edit": false,
		"group.manage": false,
		"group.lead": "scoped",
		"group.roster": "scoped",
		"group.join": "scoped",
		"group.chat_oversee": false,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": true,
		"assistant.connect": false,
		"people.create_self": "scoped",
		"household.start": "scoped",
		"household.join": "scoped",
		"household.find": "scoped",
		"household.requests": false,
		"people.merge": false,
		"team.manage": false,
		"servicetype.manage": false,
		"blockout.edit": "scoped",
		"assignment.claim": "scoped",
		"forms.manage": false,
		"forms.submissions": false,
		"workflow.manage": false,
		"workflow.work": false,
		"email.send": false,
		"email.greetings": false,
		"attendance.view": false,
		"attendance.count": "scoped",
		"attendance.manage": false,
		"checkin.run": false,
		"checkin.precheck": "scoped",
		"medical.read": "scoped",
		"medical.edit": "scoped",
		"team.lead": "scoped",
		"serve.self": "scoped",
		"prayer.submit": true,
		"prayer.manage": false,
		"home.manage": false,
		"pages.manage": false,
		"views.read": false,
		"present.view": false,
		"present.edit": false,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": false,
		"messages.send": false,
		"prayer.read": false,
		"facility.review": false,
		"notifications.setup": false,
		"serviceplan.read": "scoped",
		"serviceplan.create": false,
		"serviceplan.update": false,
		"serviceplan.edit_order": "scoped",
		"serviceplan.delete": false,
		"serviceplan.assign": false,
		"assignment.respond": "scoped",
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": false,
	},
};

const ROLES: readonly AppRole[] = [
	"admin",
	"staff",
	"planner",
	"leader",
	"volunteer",
	"member",
];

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

describe("scoped cells deny with no resource and no grants", () => {
	for (const role of ROLES) {
		for (const [permission, expected] of Object.entries(EXPECTED[role]) as [
			Permission,
			Expected,
		][]) {
			// assignment.claim depends on the account, not a resource: its own
			// describe below covers it.
			if (
				expected !== "scoped" ||
				permission === "assignment.claim" ||
				permission === "serve.self" ||
				permission === "household.start" ||
				permission === "household.join" ||
				permission === "household.find"
			)
				continue;
			it(`${role} ${permission}`, () => {
				expect(can(fixtureUser(role, { grants: {} }), permission)).toBe(false);
			});
		}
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

// ─── Self / household reads (members, volunteers, leaders) ───────────────────

describe("people.read scoped to self + own household", () => {
	for (const role of ["member", "volunteer", "leader"] as const) {
		const viewer = fixtureUser(role, { personId: "person-me" });

		it(`${role} can read their own record`, () => {
			const r: PersonReadResource = { id: "person-me", householdPersonIds: [] };
			expect(can(viewer, "people.read", r)).toBe(true);
		});

		it(`${role} can read someone in their household`, () => {
			const r: PersonReadResource = {
				id: "person-kid",
				householdPersonIds: ["person-me", "person-kid"],
			};
			expect(can(viewer, "people.read", r)).toBe(true);
			expect(can(viewer, "household.read", r)).toBe(true);
		});

		it(`${role} cannot read someone outside their household`, () => {
			const r: PersonReadResource = {
				id: "person-other",
				householdPersonIds: ["person-other", "person-spouse"],
			};
			expect(can(viewer, "people.read", r)).toBe(false);
		});

		it(`${role} has no directory access without a grant`, () => {
			expect(can(viewer, "people.read")).toBe(false);
		});
	}

	it("denies when the viewer has no linked person", () => {
		const detached = fixtureUser("member", { personId: null });
		const r: PersonReadResource = { id: "person-x", householdPersonIds: [] };
		expect(can(detached, "people.read", r)).toBe(false);
	});
});

// ─── Module grants ───────────────────────────────────────────────────────────

describe("module grants", () => {
	it("Kids lessons: everyone reads, admin / staff / Kids editors manage (docs/07 § 139)", () => {
		for (const role of ["leader", "volunteer"] as const) {
			expect(can(fixtureUser(role), "kids.manage")).toBe(false);
			const viewer = fixtureUser(role, { grants: { kids: "view" } });
			expect(can(viewer, "kids.manage")).toBe(false);
			const editor = fixtureUser(role, { grants: { kids: "edit" } });
			expect(can(editor, "kids.manage")).toBe(true);
		}
		const member = fixtureUser("member", { grants: { kids: "edit" } });
		expect(can(member, "kids.manage")).toBe(false);
		expect(can(member, "kids.read")).toBe(true);
	});

	it("Heart City Present: viewers see, editors build and run (docs/07 § 125)", () => {
		for (const role of ["leader", "volunteer", "planner"] as const) {
			const none = fixtureUser(role);
			expect(can(none, "present.view")).toBe(false);
			const viewer = fixtureUser(role, { grants: { present: "view" } });
			expect(can(viewer, "present.view")).toBe(true);
			expect(can(viewer, "present.edit")).toBe(false);
			const editor = fixtureUser(role, { grants: { present: "edit" } });
			expect(can(editor, "present.view")).toBe(true);
			expect(can(editor, "present.edit")).toBe(true);
		}
		// Members never, even with a stray grant.
		const member = fixtureUser("member", { grants: { present: "edit" } });
		expect(can(member, "present.view")).toBe(false);
	});

	it("leader with Services edit can create, update and assign — not delete", () => {
		const leader = fixtureUser("leader", { grants: { services: "edit" } });
		expect(can(leader, "serviceplan.read")).toBe(true);
		expect(can(leader, "serviceplan.create")).toBe(true);
		expect(can(leader, "serviceplan.update")).toBe(true);
		expect(can(leader, "serviceplan.assign")).toBe(true);
		expect(can(leader, "serviceplan.delete")).toBe(false);
		// Needs to see people to schedule them — but never children.
		expect(can(leader, "people.read")).toBe(true);
		expect(can(leader, "people.read_minors")).toBe(false);
	});

	it("leader with Services manage can also delete", () => {
		const leader = fixtureUser("leader", { grants: { services: "manage" } });
		expect(can(leader, "serviceplan.delete")).toBe(true);
	});

	it("leader with Services view can read plans but not change them", () => {
		const leader = fixtureUser("leader", { grants: { services: "view" } });
		expect(can(leader, "serviceplan.read")).toBe(true);
		expect(can(leader, "serviceplan.update")).toBe(false);
		expect(can(leader, "people.read")).toBe(false);
	});

	it("leader with People edit can create/update people, never delete", () => {
		const leader = fixtureUser("leader", { grants: { people: "edit" } });
		expect(can(leader, "people.read")).toBe(true);
		expect(can(leader, "people.create")).toBe(true);
		expect(can(leader, "people.update", { id: "p", userId: "u-other" })).toBe(
			true,
		);
		expect(can(leader, "people.delete")).toBe(false);
	});

	it("leader with Calendar edit can create events; manage can delete", () => {
		const edit = fixtureUser("leader", { grants: { calendar: "edit" } });
		expect(can(edit, "event.create")).toBe(true);
		expect(can(edit, "event.delete")).toBe(false);
		const manage = fixtureUser("leader", { grants: { calendar: "manage" } });
		expect(can(manage, "event.delete")).toBe(true);
	});

	it("volunteer grants are capped at view-only", () => {
		const vol = fixtureUser("volunteer", {
			grants: { services: "manage", people: "manage" },
		});
		expect(can(vol, "serviceplan.read")).toBe(true);
		expect(can(vol, "people.read")).toBe(true);
		expect(can(vol, "serviceplan.update")).toBe(false);
		expect(can(vol, "serviceplan.assign")).toBe(false);
		expect(can(vol, "people.create")).toBe(false);
		expect(can(vol, "people.read_minors")).toBe(false);
	});

	it("staff have full Services with no grant (docs/07 § 95); staff see children", () => {
		const staff = fixtureUser("staff", { grants: {} });
		for (const p of [
			"serviceplan.read",
			"serviceplan.update",
			"serviceplan.edit_order",
			"serviceplan.assign",
			"serviceplan.delete",
			"team.manage",
			"servicetype.manage",
		] as const)
			expect(can(staff, p)).toBe(true);
		expect(can(staff, "people.read_minors")).toBe(true);
	});

	it("grants never unlock admin-only permissions", () => {
		for (const role of ["staff", "leader", "volunteer", "member"] as const) {
			const u = fixtureUser(role, {
				grants: {
					people: "manage",
					services: "manage",
					calendar: "manage",
					registrations: "manage",
				},
			});
			expect(can(u, "user.role_change")).toBe(false);
			expect(can(u, "audit.read")).toBe(false);
			expect(can(u, "campus.manage")).toBe(false);
			expect(can(u, "people.delete")).toBe(false);
		}
	});

	it("members ignore grants entirely", () => {
		const member = fixtureUser("member", {
			grants: { people: "manage", services: "manage" },
		});
		expect(can(member, "people.read")).toBe(false);
		expect(can(member, "serviceplan.read")).toBe(false);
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

describe("household.family_edit — adults in the household", () => {
	const family: HouseholdFamilyResource = {
		householdId: "h1",
		adultPersonIds: ["person-member", "person-volunteer", "person-leader"],
	};
	for (const role of ["member", "volunteer", "leader"] as const) {
		it(`${role} who is an adult in the household → allowed`, () => {
			expect(can(fixtureUser(role), "household.family_edit", family)).toBe(
				true,
			);
		});
		it(`${role} not an adult there → denied`, () => {
			expect(
				can(fixtureUser(role), "household.family_edit", {
					householdId: "h1",
					adultPersonIds: ["someone-else"],
				}),
			).toBe(false);
		});
		it(`${role} with no person record → denied`, () => {
			expect(
				can(
					fixtureUser(role, { personId: null }),
					"household.family_edit",
					family,
				),
			).toBe(false);
		});
	}
});

describe("notes.leaders — leaders need People: manage", () => {
	it("leader with People: manage → allowed", () => {
		expect(
			can(
				fixtureUser("leader", { grants: { people: "manage" } }),
				"notes.leaders",
			),
		).toBe(true);
	});
	for (const level of ["view", "edit"] as const) {
		it(`leader with People: ${level} → denied`, () => {
			expect(
				can(
					fixtureUser("leader", { grants: { people: level } }),
					"notes.leaders",
				),
			).toBe(false);
		});
	}
	it("volunteer with People: manage → denied (volunteers never see notes)", () => {
		expect(
			can(
				fixtureUser("volunteer", { grants: { people: "manage" } }),
				"notes.leaders",
			),
		).toBe(false);
	});
});

describe("workflow.work — leaders need People: Edit", () => {
	it("leader: edit works cards, view doesn't, never builds", () => {
		expect(
			can(
				fixtureUser("leader", { grants: { people: "view" } }),
				"workflow.work",
			),
		).toBe(false);
		const editor = fixtureUser("leader", { grants: { people: "edit" } });
		expect(can(editor, "workflow.work")).toBe(true);
		expect(can(editor, "workflow.manage")).toBe(false);
		expect(can(fixtureUser("leader"), "workflow.work")).toBe(false);
	});
	it("volunteer with People: manage → denied", () => {
		expect(
			can(
				fixtureUser("volunteer", { grants: { people: "manage" } }),
				"workflow.work",
			),
		).toBe(false);
	});
});

describe("tags — leaders and volunteers need a People grant", () => {
	it("leader: view reads, edit applies", () => {
		const viewer = fixtureUser("leader", { grants: { people: "view" } });
		expect(can(viewer, "tags.read")).toBe(true);
		expect(can(viewer, "tags.apply")).toBe(false);
		const editor = fixtureUser("leader", { grants: { people: "edit" } });
		expect(can(editor, "tags.apply")).toBe(true);
		expect(can(editor, "tags.manage")).toBe(false);
	});
	it("leader/volunteer without a People grant → no tags", () => {
		for (const role of ["leader", "volunteer"] as const) {
			expect(can(fixtureUser(role), "tags.read")).toBe(false);
		}
	});
	it("volunteer with People: manage can read but never apply", () => {
		const vol = fixtureUser("volunteer", { grants: { people: "manage" } });
		expect(can(vol, "tags.read")).toBe(true);
		expect(can(vol, "tags.apply")).toBe(false);
	});
});

describe("saved lists — same People grants as tags", () => {
	it("leader: view opens lists, edit makes them", () => {
		const viewer = fixtureUser("leader", { grants: { people: "view" } });
		expect(can(viewer, "lists.read")).toBe(true);
		expect(can(viewer, "lists.manage")).toBe(false);
		const editor = fixtureUser("leader", { grants: { people: "edit" } });
		expect(can(editor, "lists.manage")).toBe(true);
		expect(can(editor, "lists.manage_any")).toBe(false);
	});
	it("volunteers can open but never make lists", () => {
		const vol = fixtureUser("volunteer", { grants: { people: "manage" } });
		expect(can(vol, "lists.read")).toBe(true);
		expect(can(vol, "lists.manage")).toBe(false);
		expect(can(fixtureUser("volunteer"), "lists.read")).toBe(false);
	});
});

describe("people.stats — leaders need People: view", () => {
	it("leader with a People grant sees stats; without, not", () => {
		expect(
			can(
				fixtureUser("leader", { grants: { people: "view" } }),
				"people.stats",
			),
		).toBe(true);
		expect(can(fixtureUser("leader"), "people.stats")).toBe(false);
	});
	it("volunteers never see stats", () => {
		expect(
			can(
				fixtureUser("volunteer", { grants: { people: "manage" } }),
				"people.stats",
			),
		).toBe(false);
	});
});

describe("calendar — leaders/volunteers need a Calendar grant", () => {
	it("leader: view sees the calendar, manage edits calendars", () => {
		const viewer = fixtureUser("leader", { grants: { calendar: "view" } });
		expect(can(viewer, "calendar.view")).toBe(true);
		expect(can(viewer, "calendar.manage")).toBe(false);
		const manager = fixtureUser("leader", { grants: { calendar: "manage" } });
		expect(can(manager, "calendar.manage")).toBe(true);
		expect(can(fixtureUser("leader"), "calendar.view")).toBe(false);
	});
	it("approving events needs manage-level Calendar access", () => {
		expect(
			can(
				fixtureUser("leader", { grants: { calendar: "edit" } }),
				"event.approve",
			),
		).toBe(false);
		expect(
			can(
				fixtureUser("leader", { grants: { calendar: "manage" } }),
				"event.approve",
			),
		).toBe(true);
		expect(
			can(
				fixtureUser("volunteer", { grants: { calendar: "manage" } }),
				"event.approve",
			),
		).toBe(false);
		expect(can(fixtureUser("planner"), "event.approve")).toBe(false);
	});
	it("only admins choose which calendars need approval", () => {
		expect(can(fixtureUser("admin"), "calendar.require_approval")).toBe(true);
		expect(can(fixtureUser("staff"), "calendar.require_approval")).toBe(false);
		expect(
			can(
				fixtureUser("leader", { grants: { calendar: "manage" } }),
				"calendar.require_approval",
			),
		).toBe(false);
	});
	it("only admins and staff make a calendar public", () => {
		expect(can(fixtureUser("admin"), "calendar.publish")).toBe(true);
		expect(can(fixtureUser("staff"), "calendar.publish")).toBe(true);
		expect(
			can(
				fixtureUser("leader", { grants: { calendar: "manage" } }),
				"calendar.publish",
			),
		).toBe(false);
		expect(can(fixtureUser("member"), "calendar.publish")).toBe(false);
	});
	it("volunteers can view with a grant but never manage", () => {
		const vol = fixtureUser("volunteer", { grants: { calendar: "manage" } });
		expect(can(vol, "calendar.view")).toBe(true);
		expect(can(vol, "calendar.manage")).toBe(false);
	});
});

describe("registrations", () => {
	it("leaders need a Registrations grant; volunteers can only look", () => {
		const v = fixtureUser("leader", { grants: { registrations: "view" } });
		expect(can(v, "registration.view")).toBe(true);
		expect(can(v, "registration.edit")).toBe(false);
		expect(can(v, "registration.payments")).toBe(false);
		const e = fixtureUser("leader", { grants: { registrations: "edit" } });
		expect(can(e, "registration.edit")).toBe(true);
		expect(can(e, "registration.payments")).toBe(true);
		expect(can(e, "registration.manage")).toBe(false);
		const m = fixtureUser("leader", { grants: { registrations: "manage" } });
		expect(can(m, "registration.manage")).toBe(true);
		const vol = fixtureUser("volunteer", {
			grants: { registrations: "manage" },
		});
		expect(can(vol, "registration.view")).toBe(true);
		expect(can(vol, "registration.edit")).toBe(false);
		expect(can(fixtureUser("planner"), "registration.view")).toBe(false);
		expect(can(fixtureUser("member"), "registration.view")).toBe(false);
	});
	it("anyone can sign up themselves and their own family — nobody else", () => {
		const m = fixtureUser("member", { personId: "me" });
		const family = { familyPersonIds: ["me", "kid", "spouse"] };
		expect(
			can(m, "registration.signup", { ...family, personIds: ["me", "kid"] }),
		).toBe(true);
		expect(
			can(m, "registration.signup", {
				...family,
				personIds: ["me", "stranger"],
			}),
		).toBe(false);
		expect(can(m, "registration.signup", { ...family, personIds: [] })).toBe(
			false,
		);
		expect(can(m, "registration.signup")).toBe(false);
		const noRecord = fixtureUser("member", { personId: null });
		expect(
			can(noRecord, "registration.signup", {
				familyPersonIds: [],
				personIds: ["x"],
			}),
		).toBe(false);
		// Admins sign up others through registration.edit, not this.
		expect(
			can(fixtureUser("admin"), "registration.signup", {
				...family,
				personIds: ["stranger"],
			}),
		).toBe(false);
	});
});

describe("groups", () => {
	const group = { leaderPersonIds: ["lead"], memberPersonIds: ["mem", "lead"] };
	it("leaders need a Groups grant; volunteers can only look", () => {
		const v = fixtureUser("leader", { grants: { groups: "view" } });
		expect(can(v, "group.view")).toBe(true);
		expect(can(v, "group.edit")).toBe(false);
		expect(can(v, "group.roster", group)).toBe(true);
		expect(can(v, "group.lead", group)).toBe(false);
		const e = fixtureUser("leader", { grants: { groups: "edit" } });
		expect(can(e, "group.edit")).toBe(true);
		expect(can(e, "group.lead", group)).toBe(true);
		expect(can(e, "group.manage")).toBe(false);
		const m = fixtureUser("leader", { grants: { groups: "manage" } });
		expect(can(m, "group.manage")).toBe(true);
		const vol = fixtureUser("volunteer", { grants: { groups: "manage" } });
		expect(can(vol, "group.view")).toBe(true);
		expect(can(vol, "group.edit")).toBe(false);
		expect(can(vol, "group.lead", group)).toBe(false);
		expect(can(fixtureUser("member"), "group.view")).toBe(false);
		expect(can(fixtureUser("planner"), "group.view")).toBe(false);
	});
	it("a group's own leader runs that group, from any role", () => {
		for (const role of ["member", "volunteer", "planner", "leader"] as const) {
			const u = fixtureUser(role, { personId: "lead" });
			expect(can(u, "group.lead", group)).toBe(true);
			expect(can(u, "group.roster", group)).toBe(true);
			expect(can(u, "group.edit")).toBe(false);
		}
		const other = fixtureUser("member", { personId: "mem" });
		expect(can(other, "group.lead", group)).toBe(false);
		expect(can(fixtureUser("member"), "group.lead")).toBe(false);
	});
	it("only active members (and leaders) see the roster", () => {
		expect(
			can(fixtureUser("member", { personId: "mem" }), "group.roster", group),
		).toBe(true);
		expect(
			can(fixtureUser("member", { personId: "out" }), "group.roster", group),
		).toBe(false);
		expect(
			can(fixtureUser("member", { personId: null }), "group.roster", group),
		).toBe(false);
	});
	it("anyone joins themselves and their own family — nobody else", () => {
		const m = fixtureUser("member", { personId: "me" });
		const family = { familyPersonIds: ["me", "kid"] };
		expect(can(m, "group.join", { ...family, personIds: ["kid"] })).toBe(true);
		expect(can(m, "group.join", { ...family, personIds: ["stranger"] })).toBe(
			false,
		);
		expect(can(m, "group.join")).toBe(false);
	});
});

describe("people.create_self — only without a church record", () => {
	const roles: AppRole[] = [
		"admin",
		"staff",
		"planner",
		"leader",
		"volunteer",
		"member",
	];
	it.each(roles)("%s: allowed only while unlinked", (role) => {
		expect(
			can(fixtureUser(role, { personId: null }), "people.create_self"),
		).toBe(true);
		expect(can(fixtureUser(role), "people.create_self")).toBe(false);
	});
});

describe("team.manage — Services manage grant for leaders (staff always)", () => {
	it("staff", () => {
		expect(can(fixtureUser("staff"), "team.manage")).toBe(true);
	});
	it.each(["leader"] as AppRole[])("%s", (role) => {
		expect(can(fixtureUser(role), "team.manage")).toBe(false);
		expect(
			can(fixtureUser(role, { grants: { services: "edit" } }), "team.manage"),
		).toBe(false);
		expect(
			can(fixtureUser(role, { grants: { services: "manage" } }), "team.manage"),
		).toBe(true);
	});
});

describe("blockout.edit — own dates only (admin + staff: anyone)", () => {
	it.each([
		"planner",
		"leader",
		"volunteer",
		"member",
	] as AppRole[])("%s", (role) => {
		const u = fixtureUser(role);
		expect(can(u, "blockout.edit", { personId: u.personId ?? "" })).toBe(true);
		expect(can(u, "blockout.edit", { personId: "someone-else" })).toBe(false);
		expect(can(u, "blockout.edit")).toBe(false);
	});
	it("staff can edit anyone's", () => {
		expect(can(fixtureUser("staff"), "blockout.edit", { personId: "x" })).toBe(
			true,
		);
	});
});

describe("assignment.claim — anyone with a church record", () => {
	it.each([
		"admin",
		"staff",
		"planner",
		"leader",
		"volunteer",
		"member",
	] as AppRole[])("%s", (role) => {
		expect(can(fixtureUser(role), "assignment.claim")).toBe(true);
		expect(can(fixtureUser(role, { personId: null }), "assignment.claim")).toBe(
			false,
		);
	});
});

describe("serve.self — ask to join a team, set how often (docs/07 § 61)", () => {
	it.each([
		"admin",
		"staff",
		"planner",
		"leader",
		"volunteer",
		"member",
	] as AppRole[])("%s", (role) => {
		expect(can(fixtureUser(role), "serve.self")).toBe(true);
		expect(can(fixtureUser(role, { personId: null }), "serve.self")).toBe(
			false,
		);
	});
});

describe("prayer partners (docs/07 § 51)", () => {
	it("leaders and volunteers with a Prayer grant read requests", () => {
		for (const role of ["leader", "volunteer"] as const) {
			const view = fixtureUser(role, { grants: { prayer: "view" } });
			expect(can(view, "prayer.read")).toBe(true);
			expect(can(view, "prayer.manage")).toBe(false);
			const manage = fixtureUser(role, { grants: { prayer: "manage" } });
			expect(can(manage, "prayer.manage")).toBe(true);
			expect(can(fixtureUser(role), "prayer.read")).toBe(false);
		}
	});
	it("members and planners never read others' requests", () => {
		const m = fixtureUser("member", { grants: { prayer: "manage" } });
		expect(can(m, "prayer.read")).toBe(false);
		expect(can(fixtureUser("planner"), "prayer.read")).toBe(false);
	});
});

describe("facility requests (docs/07 § 52)", () => {
	it("only calendar approvers review them", () => {
		const lead = fixtureUser("leader", { grants: { calendar: "manage" } });
		expect(can(lead, "facility.review")).toBe(true);
		const edit = fixtureUser("leader", { grants: { calendar: "edit" } });
		expect(can(edit, "facility.review")).toBe(false);
		const vol = fixtureUser("volunteer", { grants: { calendar: "manage" } });
		expect(can(vol, "facility.review")).toBe(false);
		expect(can(fixtureUser("member"), "facility.review")).toBe(false);
	});
});

// ─── team.lead (docs/07 § 63) ───────────────────────────────────────────────

describe("team.lead (a leader of that serve team)", () => {
	const team: TeamLeadResource = { leaderPersonIds: ["person-lead"] };
	for (const role of ["member", "volunteer", "leader", "staff"] as const) {
		it(`${role} who leads the team may schedule it`, () => {
			const u = fixtureUser(role, { personId: "person-lead", grants: {} });
			expect(can(u, "team.lead", team)).toBe(true);
		});
		it(`${role} who doesn't lead it may ${role === "staff" ? "(staff: every team)" : "not"}`, () => {
			const u = fixtureUser(role, { personId: "person-other", grants: {} });
			expect(can(u, "team.lead", team)).toBe(role === "staff");
		});
	}
	it("a leader with Services edit may schedule any team", () => {
		const u = fixtureUser("leader", {
			personId: "person-other",
			grants: { services: "edit" },
		});
		expect(can(u, "team.lead", team)).toBe(true);
	});
	it("a volunteer's Services grant doesn't count", () => {
		const u = fixtureUser("volunteer", {
			personId: "person-other",
			grants: { services: "manage" },
		});
		expect(can(u, "team.lead", team)).toBe(false);
	});
	it("no record → no", () => {
		const u = fixtureUser("member", { personId: null });
		expect(can(u, "team.lead", team)).toBe(false);
	});
});

// ─── attendance (docs/07 § 68) ──────────────────────────────────────────────

describe("attendance.count (counting teams, e.g. Ushers)", () => {
	const event: HeadcountResource = { counterPersonIds: ["person-usher"] };
	for (const role of ["member", "volunteer", "leader", "planner"] as const) {
		it(`${role} on the counting team may enter counts`, () => {
			const u = fixtureUser(role, { personId: "person-usher", grants: {} });
			expect(can(u, "attendance.count", event)).toBe(true);
		});
		it(`${role} not on the team may not`, () => {
			const u = fixtureUser(role, { personId: "person-other", grants: {} });
			expect(can(u, "attendance.count", event)).toBe(false);
		});
	}
	it("a leader with Check-ins edit may count any event", () => {
		const u = fixtureUser("leader", {
			personId: "person-other",
			grants: { checkins: "edit" },
		});
		expect(can(u, "attendance.count", event)).toBe(true);
		expect(can(u, "attendance.view")).toBe(true);
		expect(can(u, "attendance.manage")).toBe(false);
	});
	it("a leader with Check-ins manage may change settings", () => {
		const u = fixtureUser("leader", { grants: { checkins: "manage" } });
		expect(can(u, "attendance.manage")).toBe(true);
	});
	it("a volunteer's Check-ins grant only lets them look", () => {
		const u = fixtureUser("volunteer", {
			personId: "person-other",
			grants: { checkins: "manage" },
		});
		expect(can(u, "attendance.view")).toBe(true);
		expect(can(u, "attendance.count", event)).toBe(false);
		expect(can(u, "attendance.manage")).toBe(false);
	});
	it("ushers can count but can't see the reports", () => {
		const u = fixtureUser("member", { personId: "person-usher" });
		expect(can(u, "attendance.view")).toBe(false);
	});
	it("no record → no", () => {
		const u = fixtureUser("member", { personId: null });
		expect(can(u, "attendance.count", event)).toBe(false);
	});
});

// ─── kids check-in stations (docs/07 § 69) ─────────────────────────────────

describe("checkin.run (kids check-in station)", () => {
	it("admin and staff always", () => {
		expect(can(fixtureUser("admin"), "checkin.run")).toBe(true);
		expect(can(fixtureUser("staff"), "checkin.run")).toBe(true);
	});
	for (const role of ["leader", "volunteer"] as const) {
		it(`${role} with Check-ins edit may run a station`, () => {
			const u = fixtureUser(role, { grants: { checkins: "edit" } });
			expect(can(u, "checkin.run")).toBe(true);
		});
		it(`${role} with only Check-ins view may not`, () => {
			const u = fixtureUser(role, { grants: { checkins: "view" } });
			expect(can(u, "checkin.run")).toBe(false);
		});
	}
	it("members and legacy planners never", () => {
		expect(can(fixtureUser("member"), "checkin.run")).toBe(false);
		expect(can(fixtureUser("planner"), "checkin.run")).toBe(false);
	});
});

describe("checkin.precheck (parents, members app)", () => {
	const family = {
		householdId: "h1",
		adultPersonIds: ["person-parent"],
	};
	for (const role of [
		"admin",
		"staff",
		"planner",
		"leader",
		"volunteer",
		"member",
	] as const) {
		it(`${role}: only a grown-up in the child's household`, () => {
			expect(
				can(
					fixtureUser(role, { personId: "person-parent" }),
					"checkin.precheck",
					family,
				),
			).toBe(true);
			expect(
				can(
					fixtureUser(role, { personId: "person-other" }),
					"checkin.precheck",
					family,
				),
			).toBe(false);
			expect(can(fixtureUser(role), "checkin.precheck")).toBe(false);
		});
	}
	it("no record → no", () => {
		const u = fixtureUser("member", { personId: null });
		expect(can(u, "checkin.precheck", family)).toBe(false);
	});
});

describe("medical.read / medical.edit (allergies, docs/07 § 73)", () => {
	const family = { householdId: "h1", adultPersonIds: ["person-parent"] };
	for (const perm of ["medical.read", "medical.edit"] as const) {
		it(`${perm}: admin + staff any child`, () => {
			expect(can(fixtureUser("admin"), perm, family)).toBe(true);
			expect(can(fixtureUser("staff"), perm, family)).toBe(true);
		});
		for (const role of ["planner", "leader", "volunteer", "member"] as const) {
			it(`${perm}: ${role} only for their own household`, () => {
				expect(
					can(fixtureUser(role, { personId: "person-parent" }), perm, family),
				).toBe(true);
				expect(
					can(fixtureUser(role, { personId: "person-other" }), perm, family),
				).toBe(false);
				// Check-in grants don't open other families' notes.
				expect(
					can(
						fixtureUser(role, {
							personId: "person-other",
							grants: { checkins: "manage" },
						}),
						perm,
						family,
					),
				).toBe(false);
			});
		}
	}
});

describe("Services access levels (docs/07 § 95)", () => {
	it("no team: only asks to join; nothing in Services", () => {
		for (const role of ["volunteer", "member"] as AppRole[]) {
			const u = fixtureUser(role);
			expect(can(u, "serve.self")).toBe(true);
			expect(can(u, "serviceplan.read")).toBe(false);
			expect(can(u, "serviceplan.edit_order")).toBe(false);
			expect(can(u, "serviceplan.assign")).toBe(false);
		}
	});
	it("team leaders read plans and lead only their own team", () => {
		for (const role of ["leader", "volunteer", "member"] as AppRole[]) {
			const u = fixtureUser(role, { ledTeamIds: ["t1"] });
			expect(can(u, "serviceplan.read")).toBe(true);
			expect(can(u, "serviceplan.assign")).toBe(false);
			expect(can(u, "team.manage")).toBe(false);
			expect(can(u, "serviceplan.edit_order")).toBe(false);
			expect(can(u, "team.lead", { leaderPersonIds: [u.personId ?? ""] })).toBe(
				true,
			);
			expect(can(u, "team.lead", { leaderPersonIds: ["someone"] })).toBe(false);
		}
	});
	it("leaders of a plan-editing team (e.g. Worship) can edit the order only", () => {
		for (const role of ["leader", "volunteer", "member"] as AppRole[]) {
			const u = fixtureUser(role, {
				ledTeamIds: ["worship"],
				ledPlanEditor: true,
			});
			expect(can(u, "serviceplan.edit_order")).toBe(true);
			expect(can(u, "serviceplan.update")).toBe(false);
			expect(can(u, "serviceplan.delete")).toBe(false);
		}
	});
});

describe("hand-set Services access (docs/07 § 96)", () => {
	const plan = { assignedPersonIds: ["person-member"] };
	it("full gives all of Services to any role", () => {
		const u = fixtureUser("member", { servicesAccess: "full" });
		expect(can(u, "serviceplan.assign")).toBe(true);
		expect(can(u, "team.manage")).toBe(true);
		expect(can(u, "serviceplan.edit_order")).toBe(true);
		// Only Services: nothing else changes.
		expect(can(u, "people.read")).toBe(false);
		expect(can(u, "people.read_minors")).toBe(false);
	});

	it("member keeps only their own schedule, even as a team leader", () => {
		const u = fixtureUser("leader", {
			servicesAccess: "member",
			grants: { services: "manage" },
			ledTeamIds: ["team-a"],
			ledPlanEditor: true,
		});
		expect(can(u, "serviceplan.assign")).toBe(false);
		expect(can(u, "team.lead", { leaderPersonIds: ["person-leader"] })).toBe(
			false,
		);
		expect(can(u, "serviceplan.edit_order")).toBe(false);
		expect(can(u, "serviceplan.read")).toBe(false);
		expect(
			can(u, "serviceplan.read", { assignedPersonIds: ["person-leader"] }),
		).toBe(true);
		expect(can(u, "blockout.edit", { personId: "person-leader" })).toBe(true);
	});

	it("none takes everything but asking to join", () => {
		const u = fixtureUser("volunteer", { servicesAccess: "none" });
		expect(can(u, "serviceplan.read", plan)).toBe(false);
		expect(can(u, "assignment.claim")).toBe(false);
		expect(can(u, "serve.self")).toBe(can(fixtureUser("member"), "serve.self"));
	});

	it("staff can be limited; admins never are", () => {
		const staff = fixtureUser("staff", { servicesAccess: "none" });
		expect(can(staff, "serviceplan.read")).toBe(false);
		expect(can(staff, "people.read")).toBe(true);
		const admin = fixtureUser("admin", { servicesAccess: "none" });
		expect(can(admin, "serviceplan.assign")).toBe(true);
	});

	it("auto changes nothing", () => {
		for (const role of ["member", "leader", "staff"] as const) {
			const a = fixtureUser(role);
			const b = fixtureUser(role, { servicesAccess: "auto" });
			expect(can(b, "serviceplan.assign")).toBe(can(a, "serviceplan.assign"));
		}
	});
});

describe("Claude connector (docs/07 § 105)", () => {
	it("only admins and staff may connect", () => {
		expect(can(fixtureUser("admin"), "assistant.connect")).toBe(true);
		expect(can(fixtureUser("staff"), "assistant.connect")).toBe(true);
		for (const role of ["planner", "leader", "volunteer", "member"] as const) {
			expect(can(fixtureUser(role), "assistant.connect")).toBe(false);
		}
	});
	it("through Claude, children, medical notes and admin powers are off", () => {
		const viaClaude = { ...fixtureUser("admin"), via: "assistant" as const };
		for (const p of ASSISTANT_BLOCKED) {
			expect(can(viaClaude, p)).toBe(false);
		}
		expect(can(viaClaude, "people.read")).toBe(true);
		expect(can(viaClaude, "event.create")).toBe(true);
		expect(can(viaClaude, "email.send")).toBe(true);
		expect(() => requirePermission(viaClaude, "people.read_minors")).toThrow();
	});
});

describe("household.start / household.join follow the account's record (docs/07 § 119)", () => {
	for (const role of ROLES) {
		it(`${role}: allowed with a record, refused without`, () => {
			for (const p of [
				"household.start",
				"household.join",
				"household.find",
			] as const) {
				expect(can(fixtureUser(role, { personId: "p-1" }), p)).toBe(true);
				expect(can(fixtureUser(role, { personId: null }), p)).toBe(false);
			}
		});
	}
	it("only admins and staff review family requests", () => {
		expect(can(fixtureUser("admin"), "household.requests")).toBe(true);
		expect(can(fixtureUser("staff"), "household.requests")).toBe(true);
		for (const r of ["planner", "leader", "volunteer", "member"] as const)
			expect(can(fixtureUser(r), "household.requests")).toBe(false);
	});
});
