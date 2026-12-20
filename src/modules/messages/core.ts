// Church messages (docs/07 § 115): internal `_verbNoun(user, input)`
// functions; the "use server" wrappers live in actions.ts.
// - messages.send (admin + staff): write, send now / schedule, cancel a
//   scheduled one. Audited.
// - Opening: the person it went to (their account), or the link in their
//   email. Only "opened" is kept — never more than that.

import "server-only";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { emailEnabled } from "@/lib/email/send";
import { getChurchPlace } from "@/modules/calendar/queries";
import { later } from "@/modules/groups/automations";
import { sermonTitle } from "@/modules/media/sermon-rules";
import { resolveAudience } from "./audience";
import { deliverChurchMessage } from "./deliver";
import {
	type AttachKind,
	MAX_EMAILS,
	MESSAGES_PER_HOUR,
	planMessageRecipients,
	sendTimeProblem,
} from "./rules";
import { messageIdSchema, sendMessageSchema } from "./schema";

/** The attached thing's name (and check it exists). */
async function attachLabel(
	kind: AttachKind,
	id: string | undefined,
): Promise<string | null> {
	if (kind === "none" || !id) return null;
	const missing = () => new NotFoundError("Attachment", id);
	switch (kind) {
		case "page": {
			const p = await db.churchPage.findFirst({
				where: { id, deletedAt: null },
				select: { title: true },
			});
			if (!p) throw missing();
			return p.title;
		}
		case "event": {
			const e = await db.event.findFirst({
				where: { id, deletedAt: null },
				select: { name: true },
			});
			if (!e) throw missing();
			return e.name;
		}
		case "registration": {
			const r = await db.registration.findFirst({
				where: { id, archivedAt: null },
				select: { name: true, event: { select: { name: true } } },
			});
			if (!r) throw missing();
			return r.name || r.event?.name || "Sign-up";
		}
		case "sermon": {
			const v = await db.sermon.findUnique({
				where: { youtubeId: id },
				select: { kind: true, hidden: true, title: true, youtubeTitle: true },
			});
			if (!v || v.kind !== "message" || v.hidden) throw missing();
			return sermonTitle(v);
		}
	}
}

export async function _sendChurchMessage(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ id: string; recipients: number; scheduled: boolean }> {
	const f = sendMessageSchema.parse(input);
	requirePermission(user, "messages.send");
	if (f.byEmail && !emailEnabled()) {
		throw new ConflictError(
			"Email isn't set up yet — ask an admin to add the Resend key in Vercel, or send it as an app notification.",
		);
	}
	let sendAt = now;
	if (f.when === "later" && f.sendAtLocal) {
		const { timezone } = await getChurchPlace();
		sendAt = fromCampusLocal(f.sendAtLocal, timezone);
		const problem = sendTimeProblem(sendAt, now);
		if (problem) {
			throw new ValidationError(problem, [
				{ path: ["sendAtLocal"], message: problem },
			]);
		}
	}
	const scheduled = sendAt.getTime() > now.getTime() + 60_000;
	if (!scheduled) {
		const recent = await db.churchMessage.count({
			where: {
				createdByUserId: user.id,
				createdAt: { gte: new Date(now.getTime() - 3_600_000) },
				sendAt: { lte: now },
			},
		});
		if (recent >= MESSAGES_PER_HOUR) {
			throw new ConflictError(
				"That's a lot of messages for one hour — please wait a bit, or schedule this one.",
			);
		}
	}
	const label = await attachLabel(f.attachKind, f.attachId);
	const audience = await resolveAudience(
		user,
		f.audience,
		f.audienceId ?? null,
		now,
	);
	const plan = planMessageRecipients(audience.candidates, now, f.byEmail);
	if (!plan.recipients.length) {
		throw new ValidationError("No one in that group can get a message.", []);
	}
	if (plan.withEmail > MAX_EMAILS) {
		throw new ConflictError(
			`That's more than ${MAX_EMAILS} email addresses — send it as an app notification only, or pick a smaller group.`,
		);
	}
	const id = await db.$transaction(async (tx) => {
		const m = await tx.churchMessage.create({
			data: {
				title: f.title,
				body: f.body,
				audience: f.audience,
				audienceId: audience.audienceId,
				audienceLabel: audience.label,
				attachKind: f.attachKind,
				attachId: f.attachKind === "none" ? null : (f.attachId ?? null),
				attachLabel: label,
				byPush: f.byPush,
				byEmail: f.byEmail,
				sendAt,
				createdAt: now,
				createdByUserId: user.id,
				recipientCount: plan.recipients.length,
				skippedChildren: audience.children,
			},
			select: { id: true },
		});
		await tx.churchMessageRecipient.createMany({
			data: plan.recipients.map((r) => ({
				messageId: m.id,
				personId: r.personId,
				userId: r.userId,
				email: r.email,
			})),
			skipDuplicates: true,
		});
		await audit(
			{
				actorUserId: user.id,
				action: scheduled ? "message.scheduled" : "message.sent",
				entityType: "ChurchMessage",
				entityId: m.id,
				metadata: {
					audience: f.audience,
					audienceId: audience.audienceId,
					recipients: plan.recipients.length,
					byPush: f.byPush,
					byEmail: f.byEmail,
				},
			},
			tx,
		);
		return m.id;
	});
	if (!scheduled) later((origin) => deliverChurchMessage(id, origin));
	return { id, recipients: plan.recipients.length, scheduled };
}

/** Cancel a scheduled message before it goes out. */
export async function _cancelChurchMessage(user: AppUser, input: unknown) {
	const { messageId } = messageIdSchema.parse(input);
	requirePermission(user, "messages.send");
	const done = await db.churchMessage.updateMany({
		where: { id: messageId, sentAt: null, canceledAt: null },
		data: { canceledAt: new Date() },
	});
	if (!done.count) {
		const exists = await db.churchMessage.count({ where: { id: messageId } });
		if (!exists) throw new NotFoundError("ChurchMessage", messageId);
		throw new ConflictError("It has already gone out.");
	}
	await audit({
		actorUserId: user.id,
		action: "message.canceled",
		entityType: "ChurchMessage",
		entityId: messageId,
	});
}

/** Mark a message opened by this account (and its own church record). */
export async function markOpenedByUser(
	user: AppUser,
	messageId: string,
	now = new Date(),
): Promise<void> {
	await db.churchMessageRecipient.updateMany({
		where: {
			messageId,
			openedAt: null,
			OR: [
				{ userId: user.id },
				...(user.personId ? [{ personId: user.personId }] : []),
			],
		},
		data: { openedAt: now },
	});
}

/** The link in an email: mark it opened; returns the message to show. */
export async function openFromEmail(
	recipientId: string,
	now = new Date(),
): Promise<string | null> {
	const r = await db.churchMessageRecipient.findUnique({
		where: { id: recipientId },
		select: { messageId: true, openedAt: true },
	});
	if (!r) return null;
	if (!r.openedAt) {
		await db.churchMessageRecipient.update({
			where: { id: recipientId },
			data: { openedAt: now },
		});
	}
	return r.messageId;
}
