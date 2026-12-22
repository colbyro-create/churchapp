// Workflow automations against a real database (docs/07 § 124).
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/email/send", () => ({
	EMAIL_FROM: "test@example.test",
	emailEnabled: () => false,
	sendEmail: async () => false,
}));

import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createGroup } from "@/modules/groups/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addStep,
	_addWorkflowTrigger,
	_createWorkflow,
	_removeWorkflowTrigger,
} from "../actions";
import { getWorkflowAutomations } from "../queries";
import { fireTriggers } from "../triggers";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { people: "edit" },
};

async function workflow() {
	const { id } = await _createWorkflow(admin, { template: "blank" });
	await _addStep(admin, {
		workflowId: id,
		name: "Call them",
		description: "",
		kind: "task",
		dueAfterDays: "0",
		assigneeUserId: null,
		emailSubject: "",
		emailBody: "",
	});
	return id;
}

const group = async (name: string) =>
	(await _createGroup(admin, { name, joinMode: "request" })).id;

const trig = (workflowId: string, p: Record<string, unknown>) =>
	_addWorkflowTrigger(admin, {
		workflowId,
		tagId: null,
		groupId: null,
		ministryId: null,
		...p,
	});

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("managing automations", () => {
	it("admins/staff only (workflow.manage)", async () => {
		const id = await workflow();
		await expect(
			_addWorkflowTrigger(leader, { workflowId: id, kind: "new_profile" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(getWorkflowAutomations(leader, id)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		const t = await trig(id, { kind: "new_profile" });
		await expect(
			_removeWorkflowTrigger(leader, { id: t.id }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("needs a tag for the tag kind, refuses repeats, and removes", async () => {
		const id = await workflow();
		await expect(trig(id, { kind: "tag_added" })).rejects.toThrow();
		await trig(id, { kind: "group_joined" });
		await expect(trig(id, { kind: "group_joined" })).rejects.toBeInstanceOf(
			ValidationError,
		);
		const t2 = await trig(id, {
			kind: "group_joined",
			groupId: await group("Young Adults"),
		});
		const { rows } = await getWorkflowAutomations(admin, id);
		expect(rows.map((r) => r.text)).toEqual([
			"Someone joins any group",
			expect.stringContaining("joins the group"),
		]);
		await _removeWorkflowTrigger(admin, { id: t2.id });
		expect((await getWorkflowAutomations(admin, id)).rows).toHaveLength(1);
		const log = await db.auditLog.count({
			where: { action: { startsWith: "workflow.trigger_" } },
		});
		expect(log).toBe(3);
	});

	it("drops a group picked for another kind", async () => {
		const id = await workflow();
		await trig(id, { kind: "new_profile", groupId: await group("Youth") });
		const row = await db.workflowTrigger.findFirstOrThrow({
			where: { workflowId: id },
		});
		expect(row.groupId).toBeNull();
	});
});

describe("firing", () => {
	it("adds people once, notes the automation, and skips past cards", async () => {
		const id = await workflow();
		const t = await trig(id, { kind: "new_profile" });
		expect(
			await fireTriggers({
				kind: "new_profile",
				personIds: ["seed-person-pat", "seed-person-jordan"],
			}),
		).toBe(2);
		const card = await db.workflowCard.findFirstOrThrow({
			where: { workflowId: id, personId: "seed-person-pat" },
			include: { activities: true },
		});
		expect(card.sourceTriggerId).toBe(t.id);
		expect(card.activities.map((a) => a.note)).toContain(
			"Automation: Someone new signs up",
		);
		// Finished or removed people are left alone.
		await db.workflowCard.update({
			where: { id: card.id },
			data: { status: "removed" },
		});
		expect(
			await fireTriggers({
				kind: "new_profile",
				personIds: ["seed-person-pat"],
			}),
		).toBe(0);
	});

	it("matches tags, groups and teams", async () => {
		const id = await workflow();
		const tag = await db.tag.create({ data: { name: "Baptism class" } });
		await trig(id, { kind: "tag_added", tagId: tag.id });
		const youth = await group("Youth");
		await trig(id, { kind: "group_joined", groupId: youth });
		await trig(id, {
			kind: "team_joined",
			ministryId: "seed-ministry-worship",
		});
		expect(
			await fireTriggers({
				kind: "tag_added",
				tagId: "other",
				personIds: ["seed-person-pat"],
			}),
		).toBe(0);
		// Only once the tag is really saved.
		expect(
			await fireTriggers({
				kind: "tag_added",
				tagId: tag.id,
				personIds: ["seed-person-pat"],
			}),
		).toBe(0);
		await db.personTag.create({
			data: { personId: "seed-person-pat", tagId: tag.id },
		});
		expect(
			await fireTriggers({
				kind: "tag_added",
				tagId: tag.id,
				personIds: ["seed-person-pat"],
			}),
		).toBe(1);
		expect(
			await fireTriggers({
				kind: "group_joined",
				groupId: await group("Other"),
				personIds: ["seed-person-jordan"],
			}),
		).toBe(0);
		await db.positionVolunteer.create({
			data: {
				teamPositionId: "seed-position-vocalist",
				personId: "seed-person-jordan",
			},
		});
		expect(
			await fireTriggers({
				kind: "team_joined",
				ministryId: "seed-ministry-worship",
				personIds: ["seed-person-jordan"],
			}),
		).toBe(1);
	});

	it("a deleted workflow never fires", async () => {
		const id = await workflow();
		await trig(id, { kind: "new_profile" });
		await db.workflow.update({
			where: { id },
			data: { deletedAt: new Date() },
		});
		expect(
			await fireTriggers({
				kind: "new_profile",
				personIds: ["seed-person-pat"],
			}),
		).toBe(0);
	});

	it("first check-in adds the family's grown-up once, never the child", async () => {
		const id = await workflow();
		await trig(id, { kind: "first_checkin" });
		const session = await db.checkinSession.create({
			data: { checkinEventId: "checkin-sunday", startsAt: new Date() },
		});
		await db.checkin.create({
			data: {
				sessionId: session.id,
				personId: "seed-person-ellie",
				householdId: "seed-household-thompson",
				securityCode: "AB12",
			},
		});
		const event = {
			kind: "first_checkin" as const,
			childIds: ["seed-person-ellie"],
			householdId: "seed-household-thompson",
		};
		expect(await fireTriggers(event)).toBe(1);
		const cards = await db.workflowCard.findMany({ where: { workflowId: id } });
		expect(cards.map((c) => c.personId)).toEqual(["seed-person-mike"]);
		// A second visit isn't a first.
		await db.workflowCard.deleteMany({ where: { workflowId: id } });
		const s2 = await db.checkinSession.create({
			data: { checkinEventId: "checkin-sunday", startsAt: new Date() },
		});
		await db.checkin.create({
			data: {
				sessionId: s2.id,
				personId: "seed-person-ellie",
				householdId: "seed-household-thompson",
				securityCode: "CD34",
			},
		});
		expect(await fireTriggers(event)).toBe(0);
	});
});
