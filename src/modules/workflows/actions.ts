// Follow-up workflows (docs/07 § 65).
//
// Permissions:
//   • build: _createWorkflow, _saveWorkflow, _addStep, _updateStep,
//     _moveStep, _removeStep, _deleteWorkflow, _addWorkflowTrigger,
//     _removeWorkflowTrigger → workflow.manage (admin + staff)
//   • work: _addToWorkflow, _completeStep, _moveCard, _assignCard,
//     _addCardNote, _removeCard, _restoreCard → workflow.work (admin, staff,
//     leaders with People: Edit). Children's cards also need
//     people.read_minors, and only admins/staff can be given one.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { addCard, advanceCard, applyEffects, moveCardTo } from "./engine";
import { MAX_STEPS, TEMPLATES } from "./rules";
import {
	addCardSchema,
	addStepSchema,
	addTriggerSchema,
	assignCardSchema,
	createWorkflowSchema,
	idSchema,
	moveCardSchema,
	moveStepSchema,
	noteSchema,
	updateStepSchema,
	workflowSettingsSchema,
} from "./schema";
import { sameTrigger } from "./trigger-rules";
import { workerIds } from "./workers";

async function liveWorkflow(id: string) {
	const w = await db.workflow.findFirst({
		where: { id, deletedAt: null },
		select: { id: true },
	});
	if (!w) throw new NotFoundError("Workflow", id);
	return w;
}

async function checkAssignee(userId: string | null, forMinor: boolean) {
	if (!userId) return;
	const w = await workerIds();
	if (!w.all.has(userId))
		throw new ValidationError("Pick someone from the list.");
	if (forMinor && !w.staff.has(userId))
		throw new ValidationError(
			"Only admins and staff can follow up with someone 18 or under.",
		);
}

// ─── Building ──────────────────────────────────────────────────────────────

export async function _createWorkflow(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "workflow.manage");
	const { template } = createWorkflowSchema.parse(input);
	const t = TEMPLATES.find((x) => x.key === template) ?? TEMPLATES[2];
	const wf = await db.workflow.create({
		data: {
			name: t.name,
			description: t.description || null,
			defaultAssigneeUserId: user.id,
			createdByUserId: user.id,
			steps: {
				create: t.steps.map((s, i) => ({
					position: i,
					name: s.name,
					description: s.description ?? null,
					kind: s.kind,
					dueAfterDays: s.dueAfterDays,
					emailSubject: s.emailSubject ?? null,
					emailBody: s.emailBody ?? null,
				})),
			},
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "workflow.created",
		entityType: "Workflow",
		entityId: wf.id,
		metadata: { template },
	});
	return wf;
}

export async function _saveWorkflow(user: AppUser, input: unknown) {
	requirePermission(user, "workflow.manage");
	const { id, ...data } = workflowSettingsSchema.parse(input);
	await liveWorkflow(id);
	await checkAssignee(data.defaultAssigneeUserId, false);
	await db.workflow.update({ where: { id }, data });
	return { id };
}

function cleanStep<
	T extends {
		kind: "task" | "email";
		emailSubject: string | null;
		emailBody: string | null;
		assigneeUserId: string | null;
	},
>(v: T): T {
	if (v.kind === "email") {
		if (!v.emailSubject || !v.emailBody)
			throw new ValidationError("An email step needs a subject and a message.");
		return { ...v, assigneeUserId: null };
	}
	return { ...v, emailSubject: null, emailBody: null };
}

export async function _addStep(user: AppUser, input: unknown) {
	requirePermission(user, "workflow.manage");
	const v = cleanStep(addStepSchema.parse(input));
	await liveWorkflow(v.workflowId);
	await checkAssignee(v.assigneeUserId, false);
	const [count, last] = await Promise.all([
		db.workflowStep.count({ where: { workflowId: v.workflowId } }),
		db.workflowStep.findFirst({
			where: { workflowId: v.workflowId },
			orderBy: { position: "desc" },
			select: { position: true },
		}),
	]);
	if (count >= MAX_STEPS)
		throw new ValidationError(`A workflow can have up to ${MAX_STEPS} steps.`);
	return db.workflowStep.create({
		data: { ...v, position: (last?.position ?? -1) + 1 },
		select: { id: true },
	});
}

export async function _updateStep(user: AppUser, input: unknown) {
	requirePermission(user, "workflow.manage");
	const { id, ...v } = cleanStep(updateStepSchema.parse(input));
	const step = await db.workflowStep.findUnique({
		where: { id },
		select: { workflowId: true, workflow: { select: { deletedAt: true } } },
	});
	if (!step || step.workflow.deletedAt) throw new NotFoundError("Step", id);
	await checkAssignee(v.assigneeUserId, false);
	await db.workflowStep.update({ where: { id }, data: v });
	return { id, workflowId: step.workflowId };
}

export async function _moveStep(user: AppUser, input: unknown) {
	requirePermission(user, "workflow.manage");
	const v = moveStepSchema.parse(input);
	const step = await db.workflowStep.findUnique({
		where: { id: v.id },
		select: { id: true, workflowId: true, position: true },
	});
	if (!step) throw new NotFoundError("Step", v.id);
	const neighbor = await db.workflowStep.findFirst({
		where: {
			workflowId: step.workflowId,
			position: v.dir === "up" ? { lt: step.position } : { gt: step.position },
		},
		orderBy: { position: v.dir === "up" ? "desc" : "asc" },
		select: { id: true, position: true },
	});
	if (!neighbor) return { workflowId: step.workflowId };
	await db.$transaction([
		db.workflowStep.update({
			where: { id: step.id },
			data: { position: neighbor.position },
		}),
		db.workflowStep.update({
			where: { id: neighbor.id },
			data: { position: step.position },
		}),
	]);
	return { workflowId: step.workflowId };
}

export async function _removeStep(user: AppUser, input: unknown) {
	requirePermission(user, "workflow.manage");
	const { id } = idSchema.parse(input);
	const step = await db.workflowStep.findUnique({
		where: { id },
		select: {
			workflowId: true,
			_count: { select: { cards: { where: { status: "active" } } } },
		},
	});
	if (!step) throw new NotFoundError("Step", id);
	if (step._count.cards > 0)
		throw new ValidationError(
			`${step._count.cards} ${step._count.cards === 1 ? "person is" : "people are"} on this step. Move them to another step first.`,
		);
	await db.workflowStep.delete({ where: { id } });
	return { workflowId: step.workflowId };
}

export async function _deleteWorkflow(user: AppUser, input: unknown) {
	requirePermission(user, "workflow.manage");
	const { id } = idSchema.parse(input);
	await liveWorkflow(id);
	await db.$transaction([
		db.workflow.update({ where: { id }, data: { deletedAt: new Date() } }),
		// Forms stop adding people to it.
		db.form.updateMany({
			where: { workflowId: id },
			data: { workflowId: null },
		}),
	]);
	await audit({
		actorUserId: user.id,
		action: "workflow.deleted",
		entityType: "Workflow",
		entityId: id,
	});
	return { id };
}

// ─── Automations (docs/07 § 124) ───────────────────────────────────────────

/** At most this many automations on one workflow. */
const MAX_TRIGGERS = 10;

export async function _addWorkflowTrigger(user: AppUser, input: unknown) {
	requirePermission(user, "workflow.manage");
	const v = addTriggerSchema.parse(input);
	await liveWorkflow(v.workflowId);
	if (v.tagId) {
		const tag = await db.tag.findFirst({
			where: { id: v.tagId, isActive: true },
			select: { id: true },
		});
		if (!tag) throw new ValidationError("Pick a tag from the list.");
	}
	if (v.groupId) {
		const g = await db.group.findFirst({
			where: { id: v.groupId, deletedAt: null },
			select: { id: true },
		});
		if (!g) throw new ValidationError("Pick a group from the list.");
	}
	if (v.ministryId) {
		const m = await db.ministry.findFirst({
			where: { id: v.ministryId, isActive: true },
			select: { id: true },
		});
		if (!m) throw new ValidationError("Pick a serve team from the list.");
	}
	const existing = await db.workflowTrigger.findMany({
		where: { workflowId: v.workflowId },
		select: { kind: true, tagId: true, groupId: true, ministryId: true },
	});
	if (existing.some((t) => sameTrigger(t, v)))
		throw new ValidationError("This workflow already starts that way.");
	if (existing.length >= MAX_TRIGGERS)
		throw new ValidationError(
			`A workflow can start up to ${MAX_TRIGGERS} ways.`,
		);
	const row = await db.workflowTrigger.create({
		data: { ...v, createdByUserId: user.id },
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "workflow.trigger_added",
		entityType: "Workflow",
		entityId: v.workflowId,
		metadata: { kind: v.kind },
	});
	return row;
}

export async function _removeWorkflowTrigger(user: AppUser, input: unknown) {
	requirePermission(user, "workflow.manage");
	const { id } = idSchema.parse(input);
	const t = await db.workflowTrigger.findUnique({
		where: { id },
		select: { id: true, workflowId: true, kind: true },
	});
	if (!t) throw new NotFoundError("WorkflowTrigger", id);
	await db.workflowTrigger.delete({ where: { id } });
	await audit({
		actorUserId: user.id,
		action: "workflow.trigger_removed",
		entityType: "Workflow",
		entityId: t.workflowId,
		metadata: { kind: t.kind },
	});
	return { id };
}

// ─── Working cards ─────────────────────────────────────────────────────────

/** A card the user may work: live workflow and person; children only for admins/staff. */
async function workableCard(user: AppUser, id: string, now = new Date()) {
	requirePermission(user, "workflow.work");
	const c = await db.workflowCard.findUnique({
		where: { id },
		select: {
			id: true,
			workflowId: true,
			personId: true,
			status: true,
			stepId: true,
			workflow: { select: { deletedAt: true } },
			person: { select: { birthdate: true, deletedAt: true } },
		},
	});
	if (!c || c.workflow.deletedAt || c.person.deletedAt)
		throw new NotFoundError("WorkflowCard", id);
	const minor = isProtectedMinor(c.person.birthdate, now);
	if (minor && !can(user, "people.read_minors"))
		throw new NotFoundError("WorkflowCard", id);
	return { ...c, minor };
}

export async function _addToWorkflow(
	user: AppUser,
	input: unknown,
	now = new Date(),
) {
	requirePermission(user, "workflow.work");
	const v = addCardSchema.parse(input);
	const p = await db.person.findFirst({
		where: { id: v.personId, deletedAt: null },
		select: { birthdate: true },
	});
	if (
		!p ||
		(isProtectedMinor(p.birthdate, now) && !can(user, "people.read_minors"))
	)
		throw new NotFoundError("Person", v.personId);
	const r = await addCard({ ...v, byUserId: user.id, now });
	applyEffects([r.effects]);
	return r;
}

export async function _completeStep(
	user: AppUser,
	input: unknown,
	now = new Date(),
) {
	const { id } = idSchema.parse(input);
	const c = await workableCard(user, id, now);
	if (c.status !== "active")
		throw new ValidationError("This card is already finished.");
	const effects = await db.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM workflow_cards WHERE id = ${id} FOR UPDATE`;
		const fresh = await tx.workflowCard.findUniqueOrThrow({
			where: { id },
			select: { stepId: true, status: true },
		});
		// Someone else just finished it.
		if (fresh.status !== "active" || fresh.stepId !== c.stepId) return null;
		return advanceCard(tx, id, user.id, now);
	});
	applyEffects([effects]);
	return { workflowId: c.workflowId };
}

export async function _moveCard(
	user: AppUser,
	input: unknown,
	now = new Date(),
) {
	const v = moveCardSchema.parse(input);
	const c = await workableCard(user, v.id, now);
	const effects = await db.$transaction((tx) =>
		moveCardTo(tx, v.id, v.stepId, user.id, now),
	);
	applyEffects([effects]);
	return { workflowId: c.workflowId };
}

export async function _assignCard(user: AppUser, input: unknown) {
	const v = assignCardSchema.parse(input);
	const c = await workableCard(user, v.id);
	if (c.status !== "active")
		throw new ValidationError("This card is already finished.");
	await checkAssignee(v.userId, c.minor);
	await db.$transaction([
		db.workflowCard.update({
			where: { id: v.id },
			data: { assigneeUserId: v.userId },
		}),
		db.workflowActivity.create({
			data: { cardId: v.id, kind: "assigned", userId: user.id },
		}),
	]);
	const step = c.stepId
		? await db.workflowStep.findUnique({
				where: { id: c.stepId },
				select: { kind: true },
			})
		: null;
	applyEffects([
		{
			cardId: v.id,
			alert: step?.kind === "task" && !!v.userId && v.userId !== user.id,
			email: false,
		},
	]);
	return { workflowId: c.workflowId };
}

export async function _addCardNote(user: AppUser, input: unknown) {
	const v = noteSchema.parse(input);
	await workableCard(user, v.id);
	await db.workflowActivity.create({
		data: { cardId: v.id, kind: "note", userId: user.id, note: v.note },
	});
	return { id: v.id };
}

export async function _removeCard(user: AppUser, input: unknown) {
	const { id } = idSchema.parse(input);
	const c = await workableCard(user, id);
	if (c.status !== "active")
		throw new ValidationError("This card is already finished.");
	await db.$transaction([
		db.workflowCard.update({
			where: { id },
			data: { status: "removed", dueAt: null, completedAt: new Date() },
		}),
		db.workflowActivity.create({
			data: { cardId: id, kind: "removed", userId: user.id },
		}),
	]);
	await audit({
		actorUserId: user.id,
		action: "workflow.card_removed",
		entityType: "WorkflowCard",
		entityId: id,
		metadata: { workflowId: c.workflowId, personId: c.personId },
	});
	return { workflowId: c.workflowId };
}

/** Put a finished or removed card back on a step (default: where it was, else the first). */
export async function _restoreCard(
	user: AppUser,
	input: unknown,
	now = new Date(),
) {
	const { id } = idSchema.parse(input);
	const c = await workableCard(user, id, now);
	if (c.status === "active") return { workflowId: c.workflowId };
	const other = await db.workflowCard.findFirst({
		where: {
			workflowId: c.workflowId,
			personId: c.personId,
			status: "active",
		},
		select: { id: true },
	});
	if (other)
		throw new ValidationError("They're already on this workflow again.");
	const steps = await db.workflowStep.findMany({
		where: { workflowId: c.workflowId },
		orderBy: { position: "asc" },
		select: { id: true },
	});
	const target = steps.find((s) => s.id === c.stepId) ?? steps[0];
	if (!target) throw new ValidationError("Add a step to the workflow first.");
	const effects = await db.$transaction(async (tx) => {
		await tx.workflowActivity.create({
			data: { cardId: id, kind: "restored", userId: user.id },
		});
		return moveCardTo(tx, id, target.id, user.id, now);
	});
	applyEffects([effects]);
	return { workflowId: c.workflowId };
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

/** Back to a workflow page, Tasks, or a profile only. */
function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	return /^\/(people\/workflows(\/[\w-]+)*|tasks|people\/[\w-]+)(\?[\w=&%-]*)?$/.test(
		b,
	)
		? b
		: fallback;
}

async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<unknown>,
	done?: string,
): Promise<never> {
	const user = await getCurrentUser();
	const to = back(formData, fallback);
	let msg: string | null = null;
	try {
		await fn(user);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/people/workflows", "layout");
	revalidatePath("/tasks");
	const sep = to.includes("?") ? "&" : "?";
	if (msg) redirect(`${to}${sep}msg=${encodeURIComponent(msg)}`);
	redirect(done ? `${to}${sep}done=${encodeURIComponent(done)}` : to);
}

const stepInput = (formData: FormData) => ({
	name: str(formData, "name"),
	description: str(formData, "description"),
	kind: str(formData, "kind"),
	dueAfterDays: str(formData, "dueAfterDays") || "0",
	assigneeUserId: str(formData, "assigneeUserId") || null,
	emailSubject: str(formData, "emailSubject"),
	emailBody: str(formData, "emailBody"),
});

export async function createWorkflowFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let id: string | null = null;
	try {
		id = (await _createWorkflow(user, { template: str(formData, "template") }))
			.id;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		redirect(`/people/workflows?msg=${encodeURIComponent(e.error.message)}`);
	}
	revalidatePath("/people/workflows", "layout");
	redirect(
		`/people/workflows/${id}/settings?done=${encodeURIComponent("Workflow made. Check the steps, then add people.")}`,
	);
}

export async function saveWorkflowFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(
		formData,
		`/people/workflows/${id}/settings`,
		(user) =>
			_saveWorkflow(user, {
				id,
				name: str(formData, "name"),
				description: str(formData, "description"),
				defaultAssigneeUserId: str(formData, "defaultAssigneeUserId") || null,
			}),
		"Saved.",
	);
}

export async function addStepFormAction(formData: FormData) {
	const workflowId = str(formData, "workflowId");
	return run(
		formData,
		`/people/workflows/${workflowId}/settings`,
		(user) => _addStep(user, { workflowId, ...stepInput(formData) }),
		"Step added.",
	);
}

export async function updateStepFormAction(formData: FormData) {
	return run(
		formData,
		"/people/workflows",
		(user) =>
			_updateStep(user, { id: str(formData, "id"), ...stepInput(formData) }),
		"Saved.",
	);
}

export async function moveStepFormAction(formData: FormData) {
	return run(formData, "/people/workflows", (user) =>
		_moveStep(user, { id: str(formData, "id"), dir: str(formData, "dir") }),
	);
}

export async function removeStepFormAction(formData: FormData) {
	return run(
		formData,
		"/people/workflows",
		(user) => _removeStep(user, { id: str(formData, "id") }),
		"Step removed.",
	);
}

export async function deleteWorkflowFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _deleteWorkflow(user, { id: str(formData, "id") });
	revalidatePath("/people/workflows", "layout");
	redirect(`/people/workflows?done=${encodeURIComponent("Workflow deleted.")}`);
}

export async function addToWorkflowFormAction(formData: FormData) {
	const workflowId = str(formData, "workflowId");
	const personId = str(formData, "personId");
	return run(
		formData,
		`/people/workflows/${workflowId}`,
		(user) => _addToWorkflow(user, { workflowId, personId }),
		"Added.",
	);
}

export async function completeStepFormAction(formData: FormData) {
	return run(
		formData,
		"/tasks",
		(user) => _completeStep(user, { id: str(formData, "id") }),
		"Step done.",
	);
}

export async function moveCardFormAction(formData: FormData) {
	return run(
		formData,
		"/people/workflows",
		(user) =>
			_moveCard(user, {
				id: str(formData, "id"),
				stepId: str(formData, "stepId"),
			}),
		"Moved.",
	);
}

export async function assignCardFormAction(formData: FormData) {
	return run(
		formData,
		"/people/workflows",
		(user) =>
			_assignCard(user, {
				id: str(formData, "id"),
				userId: str(formData, "userId") || null,
			}),
		"Saved.",
	);
}

export async function addCardNoteFormAction(formData: FormData) {
	return run(
		formData,
		"/people/workflows",
		(user) =>
			_addCardNote(user, {
				id: str(formData, "id"),
				note: str(formData, "note"),
			}),
		"Note added.",
	);
}

export async function removeCardFormAction(formData: FormData) {
	return run(
		formData,
		"/people/workflows",
		(user) => _removeCard(user, { id: str(formData, "id") }),
		"Removed from the workflow.",
	);
}

export async function restoreCardFormAction(formData: FormData) {
	return run(
		formData,
		"/people/workflows",
		(user) => _restoreCard(user, { id: str(formData, "id") }),
		"Back on the workflow.",
	);
}

export async function addTriggerFormAction(formData: FormData) {
	const workflowId = str(formData, "workflowId");
	return run(
		formData,
		`/people/workflows/${workflowId}/settings`,
		(user) =>
			_addWorkflowTrigger(user, {
				workflowId,
				kind: str(formData, "kind"),
				tagId: str(formData, "tagId") || null,
				groupId: str(formData, "groupId") || null,
				ministryId: str(formData, "ministryId") || null,
			}),
		"Automation added.",
	);
}

export async function removeTriggerFormAction(formData: FormData) {
	return run(
		formData,
		"/people/workflows",
		(user) => _removeWorkflowTrigger(user, { id: str(formData, "id") }),
		"Automation removed.",
	);
}
