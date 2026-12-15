// "Show me, then send" for list emails through Claude (docs/07 § 105).
// Step 1 saves a draft and returns exactly what will go out and to how
// many people. Step 2 sends only that draft — same person, not sent yet,
// under an hour old — through the normal list email (same limits, same
// skipping of children and people who turned emails off).

import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { emailEnabled } from "@/lib/email/send";
import { _sendListEmail } from "@/modules/church-email/core";
import { getListAudience } from "@/modules/church-email/queries";
import { skippedText } from "@/modules/church-email/rules";
import { sendListEmailSchema } from "@/modules/church-email/schema";

export const DRAFT_TTL_MS = 60 * 60 * 1000;

export async function draftListEmail(
	user: AppUser,
	input: unknown,
	now = new Date(),
) {
	const f = sendListEmailSchema.parse(input);
	requirePermission(user, "email.send");
	const audience = await getListAudience(user, f.listId, now);
	const draft = await db.assistantEmailDraft.create({
		data: {
			userId: user.id,
			listId: audience.listId,
			subject: f.subject,
			body: f.body,
			recipientCount: audience.recipients.length,
		},
		select: { id: true },
	});
	return {
		draftId: draft.id,
		list: audience.listName,
		emailsGoingOut: audience.recipients.length,
		skipped: skippedText(audience) || null,
		tooMany: audience.tooMany,
		emailIsSetUp: emailEnabled(),
		from: "Heart City Church <info@heartcitychurch.net>",
		subject: f.subject,
		body: f.body,
		note: "{first_name} becomes each person's first name. Show this to the person and only send after they say yes.",
	};
}

const sendDraftSchema = z.object({ draftId: z.string().min(1).max(64) });

export async function sendDraftedEmail(
	user: AppUser,
	input: unknown,
	now = new Date(),
) {
	const { draftId } = sendDraftSchema.parse(input);
	requirePermission(user, "email.send");
	const draft = await db.assistantEmailDraft.findFirst({
		where: { id: draftId, userId: user.id },
	});
	if (!draft) throw new NotFoundError("Email draft", draftId);
	if (draft.sentAt) throw new ConflictError("That email was already sent.");
	if (now.getTime() - draft.createdAt.getTime() > DRAFT_TTL_MS) {
		throw new ConflictError(
			"That draft is over an hour old — preview it again first.",
		);
	}
	// Claim it first so it can never go out twice.
	const claimed = await db.assistantEmailDraft.updateMany({
		where: { id: draft.id, sentAt: null },
		data: { sentAt: now },
	});
	if (claimed.count !== 1) {
		throw new ConflictError("That email was already sent.");
	}
	try {
		const sent = await _sendListEmail(
			user,
			{ listId: draft.listId, subject: draft.subject, body: draft.body },
			now,
		);
		await db.assistantEmailDraft.update({
			where: { id: draft.id },
			data: { listEmailId: sent.id },
		});
		await audit({
			actorUserId: user.id,
			action: "assistant.email_sent",
			entityType: "ListEmail",
			entityId: sent.id,
			metadata: { draftId: draft.id, recipients: sent.count },
		});
		return { sentTo: sent.count, listEmailId: sent.id };
	} catch (e) {
		// Didn't go: let them try again after fixing what's wrong.
		await db.assistantEmailDraft.update({
			where: { id: draft.id },
			data: { sentAt: null },
		});
		throw e;
	}
}
