// Workflows against a real database (docs/07 § 65).

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { workflowFromTemplate } from "./templates";

const mail = vi.hoisted(() => ({
	on: false,
	sent: [] as { to: string; subject: string; text: string }[],
}));
vi.mock("@/lib/email/send", () => ({
	EMAIL_FROM: "test@example.test",
	emailEnabled: () => mail.on,
	sendEmail: async (m: { to: string; subject: string; text: string }) => {
		if (!mail.on) return false;
		mail.sent.push(m);
		return true;
	},
}));

import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import {
	_createForm,
	_saveFormSettings,
	_submitForm,
} from "@/modules/forms/actions";
import { _mergePeople } from "@/modules/people-merge/merge";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addStep,
	_addToWorkflow,
	_assignCard,
	_completeStep,
	_createWorkflow,
	_deleteWorkflow,
	_moveCard,
	_removeCard,
	_removeStep,
	_restoreCard,
} from "../actions";
import { runWorkflowEmails } from "../engine";
import { sendTaskAlert } from "../notify";
import {
	getBoard,
	getCard,
	listMyTasks,
	listPersonCards,
	listWorkflows,
} from "../queries";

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
const viewer: AppUser = { ...leader, grants: { people: "view" } };
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const sender = async () => ({ statusCode: 201 });
const NOW = new Date("2026-12-12T18:00:00Z");
const DAY = 24 * 3600 * 1000;

beforeEach(async () => {
	await resetTestDb();
	mail.on = false;
	mail.sent = [];
	// The planner account acts as a leader with People: Edit.
	await db.user.update({
		where: { id: "seed-user-planner" },
		data: { role: "leader" },
	});
	await db.moduleGrant.create({
		data: { userId: "seed-user-planner", module: "people", level: "edit" },
	});
});
afterAll(async () => {
	await disconnectTestDb();
});

async function adult(email: string | null = "guest@example.test") {
	return db.person.create({
		data: {
			campusId: "seed-campus-main",
			firstName: "Grace",
			lastName: "Guest",
			email,
			birthdate: new Date("1990-01-01T00:00:00Z"),
		},
		select: { id: true },
	});
}
async function child() {
	return db.person.create({
		data: {
			campusId: "seed-campus-main",
			firstName: "Kid",
			lastName: "Guest",
			email: "kid@example.test",
			birthdate: new Date("2014-01-01T00:00:00Z"),
		},
		select: { id: true },
	});
}

describe("who can do what", () => {
	it("only admins and staff build; leaders with People: Edit work cards", async () => {
		await expect(_createWorkflow(leader, {})).rejects.toThrow(ForbiddenError);
		const { id } = await workflowFromTemplate(admin, "next_steps");
		const p = await adult();
		await expect(
			_addToWorkflow(viewer, { workflowId: id, personId: p.id }),
		).rejects.toThrow(ForbiddenError);
		await expect(
			_addToWorkflow(member, { workflowId: id, personId: p.id }),
		).rejects.toThrow(ForbiddenError);
		await expect(listWorkflows(member)).rejects.toThrow(ForbiddenError);
		expect((await listMyTasks(member)).mine).toEqual([]);
		expect(await listPersonCards(member, p.id)).toBeNull();
		const r = await _addToWorkflow(leader, { workflowId: id, personId: p.id });
		expect(r.created).toBe(true);
		// New workflows start blank (docs/07 § 135) and are audited.
		const blank = await _createWorkflow(admin, { name: "Baptism" });
		expect(
			await db.workflowStep.count({ where: { workflowId: blank.id } }),
		).toBe(0);
		expect(
			await db.auditLog.count({
				where: { action: "workflow.created", entityId: blank.id },
			}),
		).toBe(1);
	});

	it("children's cards are hidden from leaders and only go to staff", async () => {
		const { id } = await workflowFromTemplate(admin, "next_steps");
		const kid = await child();
		await expect(
			_addToWorkflow(leader, { workflowId: id, personId: kid.id }, NOW),
		).rejects.toThrow(NotFoundError);
		const { cardId } = await _addToWorkflow(
			admin,
			{ workflowId: id, personId: kid.id },
			NOW,
		);
		expect(await getCard(leader, cardId, NOW)).toBeNull();
		expect((await getBoard(leader, id, { now: NOW }))?.steps[0].cards).toEqual(
			[],
		);
		await expect(
			_assignCard(admin, { id: cardId, userId: "seed-user-planner" }),
		).rejects.toThrow(/Only admins and staff/);
		await expect(_completeStep(leader, { id: cardId })).rejects.toThrow(
			NotFoundError,
		);
		const alert = await sendTaskAlert(cardId, "https://x", sender, NOW);
		expect(alert.userId).toBe("seed-user-admin");
		expect(alert.personName).toBeNull();
	});
});

describe("moving through steps", () => {
	it("adds once, follows due dates and assignees, and finishes", async () => {
		const { id } = await workflowFromTemplate(admin, "next_steps");
		const steps = await db.workflowStep.findMany({
			where: { workflowId: id },
			orderBy: { position: "asc" },
		});
		await db.workflowStep.update({
			where: { id: steps[1].id },
			data: { assigneeUserId: "seed-user-planner" },
		});
		const p = await adult();
		const a = await _addToWorkflow(
			admin,
			{ workflowId: id, personId: p.id },
			NOW,
		);
		const again = await _addToWorkflow(
			leader,
			{ workflowId: id, personId: p.id },
			NOW,
		);
		expect(again).toMatchObject({ cardId: a.cardId, created: false });
		let card = await db.workflowCard.findUniqueOrThrow({
			where: { id: a.cardId },
		});
		expect(card.stepId).toBe(steps[0].id);
		// Default assignee = the admin who made the workflow.
		expect(card.assigneeUserId).toBe("seed-user-admin");
		expect(card.dueAt?.getTime()).toBe(NOW.getTime() + 2 * DAY);

		const tasks = await listMyTasks(admin, NOW);
		expect(tasks.mine.map((t) => t.id)).toEqual([a.cardId]);

		await _completeStep(admin, { id: a.cardId }, NOW);
		card = await db.workflowCard.findUniqueOrThrow({ where: { id: a.cardId } });
		expect(card.stepId).toBe(steps[1].id);
		expect(card.assigneeUserId).toBe("seed-user-planner");
		expect((await listMyTasks(leader, NOW)).mine).toHaveLength(1);

		await _completeStep(leader, { id: a.cardId }, NOW);
		await _completeStep(leader, { id: a.cardId }, NOW);
		card = await db.workflowCard.findUniqueOrThrow({ where: { id: a.cardId } });
		expect(card.status).toBe("completed");
		expect(card.stepId).toBeNull();
		const detail = await getCard(admin, a.cardId, NOW);
		expect(detail?.activities.map((x) => x.kind)).toContain("completed");
		// Done again → friendly error.
		await expect(_completeStep(admin, { id: a.cardId }, NOW)).rejects.toThrow(
			ValidationError,
		);
		// Can be added again once finished.
		const b = await _addToWorkflow(
			admin,
			{ workflowId: id, personId: p.id },
			NOW,
		);
		expect(b.created).toBe(true);
	});

	it("move, assign, remove (audited) and restore", async () => {
		const { id } = await workflowFromTemplate(admin, "next_steps");
		const steps = await db.workflowStep.findMany({
			where: { workflowId: id },
			orderBy: { position: "asc" },
		});
		const p = await adult();
		const { cardId } = await _addToWorkflow(
			admin,
			{ workflowId: id, personId: p.id },
			NOW,
		);
		await _moveCard(admin, { id: cardId, stepId: steps[2].id }, NOW);
		expect(
			(await db.workflowCard.findUniqueOrThrow({ where: { id: cardId } }))
				.stepId,
		).toBe(steps[2].id);
		await expect(
			_assignCard(admin, { id: cardId, userId: "seed-user-member" }),
		).rejects.toThrow(/Pick someone/);
		await _assignCard(admin, { id: cardId, userId: "seed-user-planner" });
		await expect(_removeStep(admin, { id: steps[2].id })).rejects.toThrow(
			/on this step/,
		);
		await _removeCard(leader, { id: cardId });
		expect(
			await db.auditLog.count({
				where: { action: "workflow.card_removed", entityId: cardId },
			}),
		).toBe(1);
		await _restoreCard(admin, { id: cardId }, NOW);
		const c = await db.workflowCard.findUniqueOrThrow({
			where: { id: cardId },
		});
		expect(c.status).toBe("active");
		expect(c.stepId).toBe(steps[2].id);
	});

	it("refuses a workflow with no steps; deleting hides it", async () => {
		const { id } = await _createWorkflow(admin, {});
		const p = await adult();
		await expect(
			_addToWorkflow(admin, { workflowId: id, personId: p.id }),
		).rejects.toThrow(/Add a step/);
		await expect(
			_addStep(admin, {
				workflowId: id,
				name: "Email",
				kind: "email",
				dueAfterDays: 0,
				assigneeUserId: null,
				emailSubject: "",
				emailBody: "",
			}),
		).rejects.toThrow(/subject and a message/);
		await _deleteWorkflow(admin, { id });
		expect(await listWorkflows(admin)).toEqual([]);
		expect(
			await db.auditLog.count({
				where: { action: "workflow.deleted", entityId: id },
			}),
		).toBe(1);
	});
});

describe("email steps", () => {
	it("wait until email is set up, then send once and move on", async () => {
		const { id } = await workflowFromTemplate(admin, "guest_welcome");
		const p = await adult();
		const { cardId } = await _addToWorkflow(
			admin,
			{ workflowId: id, personId: p.id },
			NOW,
		);
		let r = await runWorkflowEmails({ origin: "https://x", now: NOW, sender });
		expect(r).toEqual({ sent: 0, skipped: 0, waiting: 1 });

		mail.on = true;
		r = await runWorkflowEmails({ origin: "https://x", now: NOW, sender });
		expect(r.sent).toBe(1);
		expect(mail.sent[0]).toMatchObject({
			to: "guest@example.test",
			subject: "So glad you visited, Grace!",
		});
		const c = await db.workflowCard.findUniqueOrThrow({
			where: { id: cardId },
			select: { step: { select: { name: true } }, dueAt: true },
		});
		expect(c.step?.name).toBe("Personal call or text");
		// Running again sends nothing more.
		r = await runWorkflowEmails({ origin: "https://x", now: NOW, sender });
		expect(r.sent).toBe(0);
		// One email to the guest; the other is the admin's task alert.
		expect(mail.sent.filter((m) => m.to === "guest@example.test")).toHaveLength(
			1,
		);

		// Finish the call → week 1 email is due 5 days later, not before.
		await _completeStep(admin, { id: cardId }, NOW);
		r = await runWorkflowEmails({
			origin: "https://x",
			now: new Date(NOW.getTime() + 4 * DAY),
			sender,
		});
		expect(r.sent).toBe(0);
		r = await runWorkflowEmails({
			origin: "https://x",
			now: new Date(NOW.getTime() + 5 * DAY),
			sender,
		});
		expect(r.sent).toBe(1);
	});

	it("children and people without email are skipped, never emailed", async () => {
		mail.on = true;
		const { id } = await workflowFromTemplate(admin, "guest_welcome");
		const kid = await child();
		const noEmail = await adult(null);
		await _addToWorkflow(admin, { workflowId: id, personId: kid.id }, NOW);
		await _addToWorkflow(admin, { workflowId: id, personId: noEmail.id }, NOW);
		const r = await runWorkflowEmails({
			origin: "https://x",
			now: NOW,
			sender,
		});
		expect(r).toMatchObject({ sent: 0, skipped: 2 });
		// Only the staff task alerts for the next step went out.
		expect(mail.sent.map((m) => m.to)).not.toContain("kid@example.test");
		expect(mail.sent.every((m) => m.subject.startsWith("New task"))).toBe(true);
		const acts = await db.workflowActivity.findMany({
			where: { kind: "email_skipped" },
		});
		expect(acts).toHaveLength(2);
	});
});

describe("forms and merging", () => {
	it("a form adds the person to its workflow", async () => {
		const wf = await workflowFromTemplate(admin, "next_steps");
		const { id: formId } = await _createForm(admin, { template: "connect" });
		await _saveFormSettings(admin, {
			id: formId,
			title: "Connect card",
			isOpen: true,
			requireSignIn: false,
			notifyStaff: false,
			tagId: null,
			workflowId: wf.id,
		});
		const fields = await db.formField.findMany({ where: { formId } });
		const by = (m: string) => fields.find((f) => f.mapsTo === m)?.id as string;
		const { personId } = await _submitForm(null, {
			formId,
			adult: true,
			answers: {
				[by("first_name")]: "Form",
				[by("last_name")]: "Sender",
				[by("email")]: "form@example.test",
			},
		});
		const cards = await db.workflowCard.findMany({
			where: { personId: personId as string },
		});
		expect(cards).toHaveLength(1);
		expect(cards[0]).toMatchObject({ workflowId: wf.id, sourceFormId: formId });
		// Deleting the workflow unhooks the form.
		await _deleteWorkflow(admin, { id: wf.id });
		expect(
			(await db.form.findUniqueOrThrow({ where: { id: formId } })).workflowId,
		).toBeNull();
	});

	it("merging keeps one active card per workflow", async () => {
		const { id } = await workflowFromTemplate(admin, "next_steps");
		const a = await adult("a@example.test");
		const b = await adult("b@example.test");
		await _addToWorkflow(admin, { workflowId: id, personId: a.id }, NOW);
		await _addToWorkflow(admin, { workflowId: id, personId: b.id }, NOW);
		await _mergePeople(admin, { keepId: a.id, otherId: b.id });
		const cards = await db.workflowCard.findMany({ where: { personId: a.id } });
		expect(cards).toHaveLength(2);
		expect(cards.filter((c) => c.status === "active")).toHaveLength(1);
	});
});
