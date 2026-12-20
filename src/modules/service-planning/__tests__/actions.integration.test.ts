// Integration tests for the service-planning module. Real Postgres, fresh
// seed per test. Covers:
//   • _createService / _updateService / _softDeleteService — event + plan
//     atomicity and cascading soft-delete
//   • _addPlanItem / _reorderPlanItem — orderIndex bookkeeping incl. the
//     parked-sentinel swap that can't be verified by unit tests
//   • _assignPerson — create + replace semantics (@@unique(planId, teamPositionId))
//   • _respondToAssignment — member-own allow + member-other scoped denial
//     (the denial case couldn't be unit-tested; it requires a DB load to
//     resolve isOwnAssignment)

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _createService, _softDeleteService, _updateService } from "../actions";
import { _assignPerson, _respondToAssignment } from "../assignments/actions";
import {
	_addPlanItem,
	_movePlanItem,
	_reorderPlanItem,
} from "../items/actions";

function seededUser(role: "admin" | "planner" | "member"): AppUser {
	const byRole = {
		admin: { id: "seed-user-admin", personId: "seed-person-admin" },
		planner: { id: "seed-user-planner", personId: "seed-person-planner" },
		member: { id: "seed-user-member", personId: "seed-person-member" },
	}[role];
	return {
		id: byRole.id,
		clerkId: null,
		role,
		firstName: "Dev",
		lastName: role,
		email: `${role}@dev.local`,
		campusId: "seed-campus-main",
		personId: byRole.personId,
	};
}

beforeEach(async () => {
	await resetTestDb();
});

afterAll(async () => {
	await disconnectTestDb();
});

// ─── Services (event + plan) ────────────────────────────────────────────────

describe("_createService", () => {
	it("creates Event + ServicePlan atomically", async () => {
		const admin = seededUser("admin");
		const { planId } = await _createService(admin, {
			name: "Good Friday",
			campusId: "seed-campus-main",
			location: "Sanctuary",
			startsAt: "2026-04-03T19:00",
			endsAt: "2026-04-03T20:30",
			notes: "Tenebrae service",
		});

		const plan = await db.servicePlan.findUnique({
			where: { id: planId },
			include: { event: true },
		});
		expect(plan).not.toBeNull();
		expect(plan?.title).toBe("Good Friday");
		expect(plan?.status).toBe("draft");
		expect(plan?.event.name).toBe("Good Friday");
		expect(plan?.event.eventType).toBe("service");
		expect(plan?.event.location).toBe("Sanctuary");
		// 19:00 Chicago CDT → 00:00 UTC next day.
		expect(plan?.event.startsAt.toISOString()).toBe("2026-04-04T00:00:00.000Z");
	});

	it("writes distinct event.created and serviceplan.created audit entries", async () => {
		const admin = seededUser("admin");
		const { planId } = await _createService(admin, {
			name: "Audit Check",
			campusId: "seed-campus-main",
			location: null,
			startsAt: "2026-05-17T10:00",
			endsAt: null,
			notes: null,
		});

		const planAudit = await db.auditLog.findFirst({
			where: { entityType: "ServicePlan", entityId: planId },
		});
		expect(planAudit?.action).toBe("serviceplan.created");

		const eventId = (
			await db.servicePlan.findUnique({
				where: { id: planId },
				select: { eventId: true },
			})
		)?.eventId;
		const eventAudit = await db.auditLog.findFirst({
			where: { entityType: "Event", entityId: eventId ?? "" },
		});
		expect(eventAudit?.action).toBe("event.created");
	});

	it("rejects endsAt <= startsAt", async () => {
		const admin = seededUser("admin");
		await expect(
			_createService(admin, {
				name: "Backwards",
				campusId: "seed-campus-main",
				location: null,
				startsAt: "2026-05-17T11:00",
				endsAt: "2026-05-17T10:00",
				notes: null,
			}),
		).rejects.toMatchObject({ code: "VALIDATION" });
	});
});

describe("_updateService", () => {
	it("updates both plan fields and event fields", async () => {
		const admin = seededUser("admin");
		await _updateService(admin, {
			id: "seed-plan-sunday",
			name: "Sunday AM (renamed)",
			campusId: "seed-campus-main",
			location: "Main Hall",
			startsAt: "2026-04-26T11:00",
			endsAt: null,
			notes: "Updated from integration test",
			status: "scheduled",
		});

		const plan = await db.servicePlan.findUnique({
			where: { id: "seed-plan-sunday" },
			include: { event: true },
		});
		expect(plan?.title).toBe("Sunday AM (renamed)");
		expect(plan?.status).toBe("scheduled");
		expect(plan?.notes).toBe("Updated from integration test");
		expect(plan?.event.name).toBe("Sunday AM (renamed)");
		expect(plan?.event.location).toBe("Main Hall");
		// 11:00 Chicago CDT → 16:00 UTC.
		expect(plan?.event.startsAt.toISOString()).toBe("2026-04-26T16:00:00.000Z");
	});
});

describe("_softDeleteService", () => {
	it("cascades soft-delete to the event", async () => {
		const admin = seededUser("admin");
		await _softDeleteService(admin, { id: "seed-plan-sunday" });

		const plan = await db.servicePlan.findUnique({
			where: { id: "seed-plan-sunday" },
			include: { event: true },
		});
		expect(plan?.deletedAt).toBeInstanceOf(Date);
		expect(plan?.event.deletedAt).toBeInstanceOf(Date);
	});
});

// ─── Items — orderIndex bookkeeping + swap ────────────────────────────────

describe("_addPlanItem", () => {
	it("appends at max(orderIndex) + 1", async () => {
		const admin = seededUser("admin");
		const { id } = await _addPlanItem(admin, {
			planId: "seed-plan-sunday",
			itemType: "announcement",
			title: "Welcome announcement",
			notes: null,
			durationSeconds: 60,
			refScripture: null,
			refSongId: null,
		});

		const row = await db.servicePlanItem.findUnique({ where: { id } });
		// Seed has items at orderIndex 1, 2, 3 → next should be 4.
		expect(row?.orderIndex).toBe(4);
		expect(row?.title).toBe("Welcome announcement");
	});
});

describe("_reorderPlanItem", () => {
	it("swapping 'down' from the first item makes it second", async () => {
		const admin = seededUser("admin");
		await _reorderPlanItem(admin, {
			id: "seed-item-opening",
			direction: "down",
		});

		const opening = await db.servicePlanItem.findUnique({
			where: { id: "seed-item-opening" },
		});
		const scripture = await db.servicePlanItem.findUnique({
			where: { id: "seed-item-scripture" },
		});
		expect(opening?.orderIndex).toBe(2);
		expect(scripture?.orderIndex).toBe(1);
	});

	it("'up' at the first item is a no-op", async () => {
		const admin = seededUser("admin");
		const result = await _reorderPlanItem(admin, {
			id: "seed-item-opening",
			direction: "up",
		});
		expect(result.swappedWith).toBeNull();

		const row = await db.servicePlanItem.findUnique({
			where: { id: "seed-item-opening" },
		});
		expect(row?.orderIndex).toBe(1);
	});

	it("full-swap preserves the order relation after a round-trip", async () => {
		const admin = seededUser("admin");
		// down + up should return the plan to its original order.
		await _reorderPlanItem(admin, {
			id: "seed-item-opening",
			direction: "down",
		});
		await _reorderPlanItem(admin, {
			id: "seed-item-opening",
			direction: "up",
		});
		const items = await db.servicePlanItem.findMany({
			where: { planId: "seed-plan-sunday" },
			orderBy: { orderIndex: "asc" },
			select: { id: true },
		});
		expect(items.map((i) => i.id)).toEqual([
			"seed-item-opening",
			"seed-item-scripture",
			"seed-item-closing",
		]);
	});
});

describe("_movePlanItem (drag, docs/07 § 113)", () => {
	const order = async () =>
		(
			await db.servicePlanItem.findMany({
				where: { planId: "seed-plan-sunday" },
				orderBy: { orderIndex: "asc" },
				select: { id: true, orderIndex: true },
			})
		).map((i) => [i.id, i.orderIndex]);

	it("drags the last item to the top and renumbers 1..n", async () => {
		const r = await _movePlanItem(seededUser("admin"), {
			id: "seed-item-closing",
			toIndex: 0,
		});
		expect(r.moved).toBe(true);
		expect(await order()).toEqual([
			["seed-item-closing", 1],
			["seed-item-opening", 2],
			["seed-item-scripture", 3],
		]);
		const log = await db.auditLog.findFirst({
			where: { action: "serviceplan.item_reordered" },
		});
		expect(log?.entityId).toBe("seed-item-closing");
	});

	it("dropping in the same place changes nothing", async () => {
		const r = await _movePlanItem(seededUser("admin"), {
			id: "seed-item-scripture",
			toIndex: 1,
		});
		expect(r.moved).toBe(false);
	});

	it("members can't move items", async () => {
		await expect(
			_movePlanItem(seededUser("member"), {
				id: "seed-item-closing",
				toIndex: 0,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

// ─── Assignments ─────────────────────────────────────────────────────────

describe("_assignPerson", () => {
	it("creates a new assignment at an unfilled position", async () => {
		const admin = seededUser("admin");
		const { id, replaced } = await _assignPerson(admin, {
			planId: "seed-plan-sunday",
			teamPositionId: "seed-position-guitarist",
			personId: "seed-person-mike",
		});

		expect(replaced).toBe(false);
		const row = await db.servicePlanAssignment.findUnique({
			where: { id },
		});
		expect(row?.personId).toBe("seed-person-mike");
		expect(row?.status).toBe("unconfirmed");
	});

	it("adding a second person keeps the first (several per position)", async () => {
		const admin = seededUser("admin");
		const { replaced } = await _assignPerson(admin, {
			planId: "seed-plan-sunday",
			teamPositionId: "seed-position-worship-leader",
			personId: "seed-person-pat",
		});
		expect(replaced).toBe(false);
		const rows = await db.servicePlanAssignment.findMany({
			where: {
				planId: "seed-plan-sunday",
				teamPositionId: "seed-position-worship-leader",
			},
		});
		expect(rows.map((r) => r.personId).sort()).toEqual([
			"seed-person-pat",
			"seed-person-planner",
		]);
		// Scheduling the same person again does nothing.
		const again = await _assignPerson(admin, {
			planId: "seed-plan-sunday",
			teamPositionId: "seed-position-worship-leader",
			personId: "seed-person-pat",
		});
		expect(again.replaced).toBe(false);
		expect(
			await db.servicePlanAssignment.count({
				where: { planId: "seed-plan-sunday", personId: "seed-person-pat" },
			}),
		).toBe(1);
	});

	it("replacing a spot resets status + audit logs differently", async () => {
		const admin = seededUser("admin");
		// First, confirm the seeded planner's Worship Leader assignment.
		await _respondToAssignment(seededUser("planner"), {
			assignmentId: "seed-assignment-leader",
			response: "confirmed",
			notes: null,
		});
		const before = await db.servicePlanAssignment.findUnique({
			where: { id: "seed-assignment-leader" },
		});
		expect(before?.status).toBe("confirmed");

		// Now overwrite Worship Leader with a different person.
		const { replaced } = await _assignPerson(admin, {
			planId: "seed-plan-sunday",
			teamPositionId: "seed-position-worship-leader",
			personId: "seed-person-pat",
			replaceId: "seed-assignment-leader",
		});
		expect(replaced).toBe(true);

		const after = await db.servicePlanAssignment.findFirst({
			where: {
				planId: "seed-plan-sunday",
				teamPositionId: "seed-position-worship-leader",
			},
		});
		expect(after?.personId).toBe("seed-person-pat");
		expect(after?.status).toBe("unconfirmed"); // reset
		expect(after?.respondedAt).toBeNull();

		// Audit trail should include the "_replaced" action.
		const replacedAudit = await db.auditLog.findFirst({
			where: {
				entityType: "ServicePlanAssignment",
				action: "serviceplan.assignment_replaced",
			},
		});
		expect(replacedAudit).not.toBeNull();
	});
});

describe("_respondToAssignment", () => {
	it("member confirms their own assignment", async () => {
		const member = seededUser("member");
		await _respondToAssignment(member, {
			assignmentId: "seed-assignment-vocalist",
			response: "confirmed",
			notes: null,
		});

		const row = await db.servicePlanAssignment.findUnique({
			where: { id: "seed-assignment-vocalist" },
		});
		expect(row?.status).toBe("confirmed");
		expect(row?.respondedAt).toBeInstanceOf(Date);
	});

	it("member cannot respond to someone else's assignment (scoped denial)", async () => {
		const member = seededUser("member");
		await expect(
			_respondToAssignment(member, {
				assignmentId: "seed-assignment-leader", // planner's assignment
				response: "declined",
				notes: null,
			}),
		).rejects.toThrow(ForbiddenError);

		// Confirm the assignment is untouched.
		const row = await db.servicePlanAssignment.findUnique({
			where: { id: "seed-assignment-leader" },
		});
		expect(row?.status).toBe("unconfirmed");
	});

	it("admin can respond on any assignment", async () => {
		const admin = seededUser("admin");
		await _respondToAssignment(admin, {
			assignmentId: "seed-assignment-leader",
			response: "confirmed",
			notes: "Admin overrode",
		});

		const row = await db.servicePlanAssignment.findUnique({
			where: { id: "seed-assignment-leader" },
		});
		expect(row?.status).toBe("confirmed");
		expect(row?.notes).toBe("Admin overrode");
	});
});
