// Moving people through workflows (docs/07 § 65). Shared by the actions,
// forms (a form can add its sender) and the daily job (email steps).

import "server-only";
import type { Prisma } from "@prisma/client";
import { ValidationError } from "@/lib/auth/errors";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { later } from "@/modules/groups/automations";
import type { PushSender } from "@/modules/notifications/send";
import { sendTaskAlert } from "./notify";
import {
	assigneeFor,
	dueAtFor,
	emailSkipReason,
	nextStep,
	stepEmail,
} from "./rules";

type Tx = Prisma.TransactionClient;

/** What to do once the change is saved: tell the new assignee, send an email now. */
export type Effects = { cardId: string; alert: boolean; email: boolean };

const stepSelect = {
	id: true,
	position: true,
	name: true,
	kind: true,
	dueAfterDays: true,
	assigneeUserId: true,
} as const;

/** Put a card on a step (due date, assignee, history). */
async function enterStep(
	tx: Tx,
	card: { id: string; assigneeUserId: string | null },
	step: Prisma.WorkflowStepGetPayload<{ select: typeof stepSelect }>,
	workflowDefault: string | null,
	byUserId: string | null,
	now: Date,
): Promise<Effects> {
	const assignee = assigneeFor(step, card.assigneeUserId, workflowDefault);
	const dueAt = dueAtFor(now, step.dueAfterDays);
	await tx.workflowCard.update({
		where: { id: card.id },
		data: {
			stepId: step.id,
			stepStartedAt: now,
			dueAt,
			assigneeUserId: assignee,
			status: "active",
			completedAt: null,
		},
	});
	if (assignee !== card.assigneeUserId) {
		await tx.workflowActivity.create({
			data: {
				cardId: card.id,
				kind: "assigned",
				stepName: step.name,
				userId: byUserId,
				note: null,
			},
		});
	}
	return {
		cardId: card.id,
		alert: step.kind === "task" && assignee !== null && assignee !== byUserId,
		email: step.kind === "email" && dueAt.getTime() <= now.getTime(),
	};
}

/** Lock the workflow row so two adds of the same person can't race. */
async function lockWorkflow(tx: Tx, workflowId: string) {
	await tx.$queryRaw`SELECT id FROM workflows WHERE id = ${workflowId} FOR UPDATE`;
}

/**
 * Add someone to a workflow at its first step. Already on it (active) →
 * nothing changes. Throws when the workflow has no steps.
 */
export async function addCard(input: {
	workflowId: string;
	personId: string;
	byUserId: string | null;
	sourceFormId?: string | null;
	/** Automation that added them (docs/07 § 124). */
	sourceTriggerId?: string | null;
	/** History note, e.g. "Automation: got the tag Baptism class". */
	note?: string | null;
	now?: Date;
}): Promise<{ cardId: string; created: boolean; effects: Effects | null }> {
	const now = input.now ?? new Date();
	return db.$transaction(async (tx) => {
		await lockWorkflow(tx, input.workflowId);
		const wf = await tx.workflow.findFirst({
			where: { id: input.workflowId, deletedAt: null },
			select: {
				defaultAssigneeUserId: true,
				steps: { orderBy: { position: "asc" }, select: stepSelect },
			},
		});
		if (!wf) throw new ValidationError("That workflow isn't there anymore.");
		const first = wf.steps[0];
		if (!first) throw new ValidationError("Add a step to the workflow first.");
		const existing = await tx.workflowCard.findFirst({
			where: {
				workflowId: input.workflowId,
				personId: input.personId,
				status: "active",
			},
			select: { id: true },
		});
		if (existing) return { cardId: existing.id, created: false, effects: null };
		const card = await tx.workflowCard.create({
			data: {
				workflowId: input.workflowId,
				personId: input.personId,
				addedByUserId: input.byUserId,
				sourceFormId: input.sourceFormId ?? null,
				sourceTriggerId: input.sourceTriggerId ?? null,
				stepStartedAt: now,
			},
			select: { id: true, assigneeUserId: true },
		});
		await tx.workflowActivity.create({
			data: {
				cardId: card.id,
				kind: "added",
				stepName: first.name,
				userId: input.byUserId,
				note: input.note ?? (input.sourceFormId ? "From a form" : null),
			},
		});
		const effects = await enterStep(
			tx,
			card,
			first,
			wf.defaultAssigneeUserId,
			input.byUserId,
			now,
		);
		return { cardId: card.id, created: true, effects };
	});
}

/** Finish the card's current step: on to the next, or done at the end. */
export async function advanceCard(
	tx: Tx,
	cardId: string,
	byUserId: string | null,
	now: Date,
	kind: "step_done" | "email_sent" | "email_skipped" = "step_done",
	note: string | null = null,
): Promise<Effects | null> {
	const card = await tx.workflowCard.findUniqueOrThrow({
		where: { id: cardId },
		select: {
			id: true,
			assigneeUserId: true,
			stepId: true,
			step: { select: { name: true } },
			workflow: {
				select: {
					defaultAssigneeUserId: true,
					steps: { select: stepSelect },
				},
			},
		},
	});
	await tx.workflowActivity.create({
		data: {
			cardId,
			kind,
			stepName: card.step?.name ?? null,
			userId: byUserId,
			note,
		},
	});
	const next = nextStep(card.workflow.steps, card.stepId);
	if (!next) {
		await tx.workflowCard.update({
			where: { id: cardId },
			data: {
				status: "completed",
				stepId: null,
				dueAt: null,
				completedAt: now,
			},
		});
		await tx.workflowActivity.create({
			data: { cardId, kind: "completed", userId: byUserId },
		});
		return null;
	}
	return enterStep(
		tx,
		card,
		next,
		card.workflow.defaultAssigneeUserId,
		byUserId,
		now,
	);
}

/** Jump a card to any step of its workflow. */
export async function moveCardTo(
	tx: Tx,
	cardId: string,
	stepId: string,
	byUserId: string,
	now: Date,
): Promise<Effects> {
	const card = await tx.workflowCard.findUniqueOrThrow({
		where: { id: cardId },
		select: {
			id: true,
			assigneeUserId: true,
			workflow: {
				select: {
					defaultAssigneeUserId: true,
					steps: { where: { id: stepId }, select: stepSelect },
				},
			},
		},
	});
	const step = card.workflow.steps[0];
	if (!step) throw new ValidationError("Pick a step from this workflow.");
	await tx.workflowActivity.create({
		data: { cardId, kind: "moved", stepName: step.name, userId: byUserId },
	});
	return enterStep(
		tx,
		card,
		step,
		card.workflow.defaultAssigneeUserId,
		byUserId,
		now,
	);
}

/** After saving: alert the new assignee and send a due email (after the response). */
export function applyEffects(effects: ReadonlyArray<Effects | null>): void {
	for (const e of effects) {
		if (!e) continue;
		if (e.alert) later((origin) => sendTaskAlert(e.cardId, origin));
		if (e.email)
			later((origin) => runWorkflowEmails({ origin, cardIds: [e.cardId] }));
	}
}

/**
 * Send every email step that's due (the daily job), or just these cards.
 * Each card is locked while it's handled so an email never goes twice.
 * Off until email is set up — cards wait on the step.
 */
export async function runWorkflowEmails(opts: {
	origin: string;
	now?: Date;
	cardIds?: string[];
	sender?: PushSender | null;
}): Promise<{ sent: number; skipped: number; waiting: number }> {
	const now = opts.now ?? new Date();
	const out = { sent: 0, skipped: 0, waiting: 0 };
	const due = await db.workflowCard.findMany({
		where: {
			status: "active",
			dueAt: { lte: now },
			step: { kind: "email" },
			workflow: { deletedAt: null },
			person: { deletedAt: null },
			...(opts.cardIds ? { id: { in: opts.cardIds } } : {}),
		},
		select: { id: true },
		orderBy: { dueAt: "asc" },
		take: 500,
	});
	if (!emailEnabled()) {
		out.waiting = due.length;
		return out;
	}
	for (const { id } of due) {
		const alerts: string[] = [];
		// A card can pass several email steps in a row when they're all due.
		for (let guard = 0; guard < 30; guard++) {
			const r = await db.$transaction(
				async (tx) => {
					await tx.$queryRaw`SELECT id FROM workflow_cards WHERE id = ${id} FOR UPDATE`;
					const c = await tx.workflowCard.findUnique({
						where: { id },
						select: {
							status: true,
							dueAt: true,
							step: {
								select: {
									kind: true,
									name: true,
									emailSubject: true,
									emailBody: true,
								},
							},
							person: {
								select: {
									firstName: true,
									nickname: true,
									lastName: true,
									email: true,
									birthdate: true,
									deletedAt: true,
								},
							},
						},
					});
					if (
						!c ||
						c.status !== "active" ||
						c.step?.kind !== "email" ||
						!c.dueAt ||
						c.dueAt > now ||
						c.person.deletedAt
					)
						return null;
					const skip = emailSkipReason({
						email: c.person.email,
						isMinor: isProtectedMinor(c.person.birthdate, now),
					});
					if (skip) {
						out.skipped++;
						return advanceCard(tx, id, null, now, "email_skipped", skip);
					}
					const m = stepEmail(c.step, {
						firstName: c.person.nickname || c.person.firstName,
						lastName: c.person.lastName,
					});
					const ok = await sendEmail({ to: c.person.email as string, ...m });
					if (!ok) return null; // Try again next time.
					out.sent++;
					return advanceCard(tx, id, null, now, "email_sent", m.subject);
				},
				{ timeout: 20000 },
			);
			if (!r) break;
			if (r.alert) alerts.push(r.cardId);
			if (!r.email) break;
		}
		for (const cardId of alerts)
			await sendTaskAlert(cardId, opts.origin, opts.sender);
	}
	return out;
}
