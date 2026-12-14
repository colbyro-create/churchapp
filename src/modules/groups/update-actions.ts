// Group leader updates (docs/07 § 89): a group's own leaders (group.lead,
// scoped to the group; staff with group.edit too) post one short note
// that shows first in the group until its last day. Posting also puts it
// in the group chat, so the usual chat alerts go out (members, parents of
// children in the group; not the author, not people who muted the chat).

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { notifyChatMessage } from "@/modules/notifications/chat-notify";
import { churchTodayKey, loadGroupResource } from "./queries";
import {
	UPDATE_MAX_DAYS,
	UPDATE_MAX_LENGTH,
	untilAllowed,
	updateChatText,
} from "./update-rules";

const postSchema = z.object({
	groupId: z.string().min(1),
	text: z
		.string()
		.trim()
		.min(1, "Write the update first.")
		.max(
			UPDATE_MAX_LENGTH,
			`Updates can be up to ${UPDATE_MAX_LENGTH} letters.`,
		),
	until: z.string().trim().min(1, "Choose the last day to show it."),
});
const clearSchema = z.object({ groupId: z.string().min(1) });

async function requireLeadableGroup(user: AppUser, groupId: string) {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) throw new NotFoundError("Group", groupId);
	requirePermission(user, "group.lead", loaded.resource);
	return loaded;
}

export async function _postGroupUpdate(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ messageId: string }> {
	const f = postSchema.parse(input);
	await requireLeadableGroup(user, f.groupId);
	const today = await churchTodayKey(now);
	if (!untilAllowed(f.until, today)) {
		throw new ValidationError(
			`Pick a last day from today to ${UPDATE_MAX_DAYS} days ahead.`,
			[{ path: ["until"], message: "Out of range" }],
		);
	}
	return db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id: f.groupId },
			data: {
				updateText: f.text,
				updatePostedAt: now,
				updateUntil: new Date(`${f.until}T00:00:00Z`),
				updateByUserId: user.id,
			},
		});
		const message = await tx.groupMessage.create({
			data: {
				groupId: f.groupId,
				authorUserId: user.id,
				body: updateChatText(f.text),
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.update_posted",
				entityType: "Group",
				entityId: f.groupId,
				metadata: { until: f.until },
			},
			tx,
		);
		return { messageId: message.id };
	});
}

export async function _clearGroupUpdate(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = clearSchema.parse(input);
	await requireLeadableGroup(user, f.groupId);
	await db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id: f.groupId },
			data: {
				updateText: null,
				updatePostedAt: null,
				updateUntil: null,
				updateByUserId: null,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.update_removed",
				entityType: "Group",
				entityId: f.groupId,
			},
			tx,
		);
	});
}

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function back(groupId: string, msg?: string) {
	const base = `/my/groups/${encodeURIComponent(groupId)}`;
	return msg ? `${base}?msg=${encodeURIComponent(msg)}#update` : base;
}

export async function postGroupUpdateFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const groupId = str(formData, "groupId");
	let messageId: string;
	try {
		({ messageId } = await _postGroupUpdate(user, {
			groupId,
			text: str(formData, "text"),
			until: str(formData, "until"),
		}));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN") throw err;
		redirect(back(groupId, e.error.issues?.[0]?.message ?? e.error.message));
	}
	// The app alert goes out after the reply (docs/07 § 43).
	after(() => notifyChatMessage(messageId).then(() => undefined));
	revalidatePath("/my/groups");
	redirect(back(groupId));
}

export async function clearGroupUpdateFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const groupId = str(formData, "groupId");
	try {
		await _clearGroupUpdate(user, { groupId });
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN") throw err;
		redirect(back(groupId, e.error.message));
	}
	revalidatePath("/my/groups");
	redirect(back(groupId));
}
