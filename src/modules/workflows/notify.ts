// Workflow task alerts (docs/07 § 65): the person who gets a card at a task
// step hears about it (app notification + email). A child is never named.

import "server-only";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import { taskAlertEmail, taskAlertPayload } from "./rules";

export async function sendTaskAlert(
	cardId: string,
	origin: string,
	sender?: PushSender | null,
	now = new Date(),
): Promise<{ userId: string | null; personName: string | null }> {
	const c = await db.workflowCard.findUnique({
		where: { id: cardId },
		select: {
			id: true,
			status: true,
			assigneeUserId: true,
			step: { select: { name: true, kind: true } },
			workflow: { select: { name: true, deletedAt: true } },
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
		},
	});
	if (
		!c ||
		c.status !== "active" ||
		!c.assigneeUserId ||
		c.step?.kind !== "task" ||
		c.workflow.deletedAt
	)
		return { userId: null, personName: null };
	const to = await db.user.findFirst({
		where: { id: c.assigneeUserId, deletedAt: null },
		select: { id: true, email: true },
	});
	if (!to) return { userId: null, personName: null };
	const personName = isProtectedMinor(c.person.birthdate, now)
		? null
		: `${c.person.nickname || c.person.firstName} ${c.person.lastName}`.trim();
	const text = {
		stepName: c.step.name,
		workflowName: c.workflow.name,
		personName,
		origin,
		path: `/people/workflows/cards/${c.id}`,
	};
	const payload = taskAlertPayload(text);
	if (sender === undefined) await sendPushToUsers([to.id], payload);
	else await sendPushToUsers([to.id], payload, sender);
	if (emailEnabled() && to.email)
		await sendEmail({ to: to.email, ...taskAlertEmail(text) });
	return { userId: to.id, personName };
}
