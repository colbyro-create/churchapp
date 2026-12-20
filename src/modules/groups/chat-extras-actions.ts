// Group chat extras (docs/07 § 115): reactions, quick polls, photos and the
// group Prayer tab. Who may do what follows the chat rules (chat-rules.ts):
// - React + vote: people who can post, plus the people in a youth group
//   (students still can't post). Parents reading along and staff reading
//   for oversight don't.
// - Start a poll, add a photo, share a prayer request: people who can post
//   (in a youth group: its leaders only).
// - Close a poll, mark a prayer answered, remove a prayer request: the
//   person who made it, a group leader, or staff (group.chat_oversee).
// No private messages; nothing here changes who can read the group.

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { isStorageConfigured, signUpload } from "@/lib/storage/s3";
import {
	notifyChatMessage,
	notifyGroupPrayer,
} from "@/modules/notifications/chat-notify";
import { loadChatAccess } from "./chat-access";
import {
	canChangePrayer,
	chatPhotoKey,
	cleanPollOptions,
	isReaction,
	MAX_ANSWER_NOTE,
	MAX_CHAT_PHOTO_BYTES,
	MAX_PRAYER_LENGTH,
	POLL_QUESTION_MAX,
	pickedOptions,
} from "./chat-rules";

async function access(user: AppUser, groupId: string) {
	const chat = await loadChatAccess(user, groupId);
	if (!chat?.access.read) throw new NotFoundError("Group", groupId);
	return chat;
}

const postRefusal = (youth: boolean) =>
	new ForbiddenError(
		youth
			? "Only leaders post in this group."
			: "Only people in this group can post.",
	);

// ─── Reactions ─────────────────────────────────────────────────────────────

const reactSchema = z.object({
	messageId: z.string().min(1),
	emoji: z.string().refine(isReaction, "Pick one of the reactions."),
});

/** Tap a reaction on, or off again. */
export async function _toggleReaction(
	user: AppUser,
	input: unknown,
): Promise<{ on: boolean }> {
	const f = reactSchema.parse(input);
	const m = await db.groupMessage.findFirst({
		where: { id: f.messageId, deletedAt: null, group: { deletedAt: null } },
		select: { groupId: true },
	});
	if (!m) throw new NotFoundError("GroupMessage", f.messageId);
	const chat = await access(user, m.groupId);
	if (!chat.access.react) {
		throw new ForbiddenError("Only people in this group can react.");
	}
	const key = {
		messageId_userId_emoji: {
			messageId: f.messageId,
			userId: user.id,
			emoji: f.emoji,
		},
	};
	const existing = await db.groupMessageReaction.findUnique({ where: key });
	if (existing) {
		await db.groupMessageReaction.delete({ where: key });
		return { on: false };
	}
	await db.groupMessageReaction.createMany({
		data: [{ messageId: f.messageId, userId: user.id, emoji: f.emoji }],
		skipDuplicates: true,
	});
	return { on: true };
}

// ─── Polls ─────────────────────────────────────────────────────────────────

const pollSchema = z.object({
	groupId: z.string().min(1),
	question: z
		.string()
		.trim()
		.min(1, "Write the question.")
		.max(POLL_QUESTION_MAX, "Questions can be up to 200 characters."),
	options: z.array(z.string()).max(20),
	multiple: z.boolean().default(false),
});

/** Post a poll: a chat message (the question) with its answers. */
export async function _createPoll(
	user: AppUser,
	input: unknown,
): Promise<{ messageId: string; pollId: string }> {
	const f = pollSchema.parse(input);
	const chat = await access(user, f.groupId);
	if (!chat.access.post) throw postRefusal(chat.access.youth);
	const cleaned = cleanPollOptions(f.options);
	if (!cleaned.ok) throw new ValidationError(cleaned.message, []);
	return db.$transaction(async (tx) => {
		const msg = await tx.groupMessage.create({
			data: { groupId: f.groupId, authorUserId: user.id, body: f.question },
			select: { id: true },
		});
		const poll = await tx.groupPoll.create({
			data: {
				groupId: f.groupId,
				messageId: msg.id,
				question: f.question,
				multiple: f.multiple,
				options: {
					create: cleaned.options.map((label, position) => ({
						label,
						position,
					})),
				},
			},
			select: { id: true },
		});
		return { messageId: msg.id, pollId: poll.id };
	});
}

const voteSchema = z.object({
	pollId: z.string().min(1),
	optionIds: z.array(z.string().min(1)).max(20),
});

async function requirePoll(pollId: string) {
	const p = await db.groupPoll.findFirst({
		where: {
			id: pollId,
			group: { deletedAt: null },
			message: { deletedAt: null },
		},
		select: {
			id: true,
			groupId: true,
			multiple: true,
			closedAt: true,
			message: { select: { authorUserId: true } },
			options: { select: { id: true } },
		},
	});
	if (!p) throw new NotFoundError("GroupPoll", pollId);
	return p;
}

/** Vote (or change your vote). Picking nothing takes your vote back. */
export async function _votePoll(user: AppUser, input: unknown) {
	const f = voteSchema.parse(input);
	const p = await requirePoll(f.pollId);
	const chat = await access(user, p.groupId);
	if (!chat.access.react) {
		throw new ForbiddenError("Only people in this group can vote.");
	}
	if (p.closedAt) throw new ConflictError("This poll is closed.");
	const picked = pickedOptions(
		f.optionIds,
		p.options.map((o) => o.id),
		p.multiple,
	);
	await db.$transaction(async (tx) => {
		await tx.groupPollVote.deleteMany({
			where: { pollId: p.id, userId: user.id },
		});
		if (picked.length) {
			await tx.groupPollVote.createMany({
				data: picked.map((optionId) => ({
					pollId: p.id,
					optionId,
					userId: user.id,
				})),
				skipDuplicates: true,
			});
		}
	});
	return { picked };
}

/** Close a poll: its author, a group leader or staff. */
export async function _closePoll(user: AppUser, input: unknown) {
	const { pollId } = z.object({ pollId: z.string().min(1) }).parse(input);
	const p = await requirePoll(pollId);
	const chat = await access(user, p.groupId);
	if (!chat.access.moderate && p.message.authorUserId !== user.id) {
		throw new ForbiddenError("Only the person who asked can close it.");
	}
	if (p.closedAt) return;
	await db.groupPoll.update({
		where: { id: p.id },
		data: { closedAt: new Date() },
	});
}

// ─── Photos ────────────────────────────────────────────────────────────────

const photoSchema = z.object({
	groupId: z.string().min(1),
	size: z.number().int().positive(),
});

/** Step 1 of a photo: a signed link the phone uploads the JPEG to. */
export async function _startChatPhoto(
	user: AppUser,
	input: unknown,
	sign: typeof signUpload = signUpload,
	configured: () => boolean = isStorageConfigured,
): Promise<{ key: string; uploadUrl: string }> {
	const f = photoSchema.parse(input);
	const chat = await access(user, f.groupId);
	if (!chat.access.post) throw postRefusal(chat.access.youth);
	if (!configured()) {
		throw new ForbiddenError("Photo storage isn't set up yet.");
	}
	if (f.size > MAX_CHAT_PHOTO_BYTES) {
		throw new ValidationError("That photo is too big. Try another.", []);
	}
	const key = chatPhotoKey(f.groupId, randomUUID());
	const uploadUrl = await sign(key, "image/jpeg", f.size);
	return { key, uploadUrl };
}

// ─── Group prayer requests ─────────────────────────────────────────────────

const shareSchema = z.object({
	groupId: z.string().min(1),
	body: z
		.string()
		.trim()
		.min(1, "Write what you'd like prayer for.")
		.max(MAX_PRAYER_LENGTH, "Prayer requests can be up to 1,000 characters."),
});

export async function _sharePrayer(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = shareSchema.parse(input);
	const chat = await access(user, f.groupId);
	if (!chat.access.post) throw postRefusal(chat.access.youth);
	return db.groupPrayerRequest.create({
		data: { groupId: f.groupId, authorUserId: user.id, body: f.body },
		select: { id: true },
	});
}

async function requirePrayer(requestId: string) {
	const r = await db.groupPrayerRequest.findFirst({
		where: { id: requestId, deletedAt: null, group: { deletedAt: null } },
		select: { id: true, groupId: true, authorUserId: true, answeredAt: true },
	});
	if (!r) throw new NotFoundError("GroupPrayerRequest", requestId);
	return r;
}

const requestIdSchema = z.object({ requestId: z.string().min(1) });

/** "I prayed" — tap again to take it back. */
export async function _markPrayed(
	user: AppUser,
	input: unknown,
): Promise<{ on: boolean }> {
	const { requestId } = requestIdSchema.parse(input);
	const r = await requirePrayer(requestId);
	const chat = await access(user, r.groupId);
	if (!chat.access.react) {
		throw new ForbiddenError("Only people in this group can do that.");
	}
	const key = { requestId_userId: { requestId, userId: user.id } };
	if (await db.groupPrayerMark.findUnique({ where: key })) {
		await db.groupPrayerMark.delete({ where: key });
		return { on: false };
	}
	await db.groupPrayerMark.createMany({
		data: [{ requestId, userId: user.id }],
		skipDuplicates: true,
	});
	return { on: true };
}

const answerSchema = z.object({
	requestId: z.string().min(1),
	note: z.preprocess(
		(v) => (v === "" || v == null ? undefined : v),
		z.string().trim().max(MAX_ANSWER_NOTE).optional(),
	),
	/** false = not answered after all. */
	answered: z.boolean().default(true),
});

export async function _answerPrayer(user: AppUser, input: unknown) {
	const f = answerSchema.parse(input);
	const r = await requirePrayer(f.requestId);
	const chat = await access(user, r.groupId);
	if (!canChangePrayer(chat.access, r, user.id)) {
		throw new ForbiddenError("You can't change this prayer request.");
	}
	await db.groupPrayerRequest.update({
		where: { id: r.id },
		data: f.answered
			? { answeredAt: r.answeredAt ?? new Date(), answerNote: f.note ?? null }
			: { answeredAt: null, answerNote: null },
	});
}

export async function _removePrayer(user: AppUser, input: unknown) {
	const { requestId } = requestIdSchema.parse(input);
	const r = await requirePrayer(requestId);
	const chat = await access(user, r.groupId);
	if (!canChangePrayer(chat.access, r, user.id)) {
		throw new ForbiddenError("You can't remove this prayer request.");
	}
	await db.$transaction(async (tx) => {
		await tx.groupPrayerRequest.update({
			where: { id: r.id },
			data: { deletedAt: new Date(), deletedByUserId: user.id },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.prayer_removed",
				entityType: "Group",
				entityId: r.groupId,
				metadata: { requestId: r.id, own: r.authorUserId === user.id },
			},
			tx,
		);
	});
}

// ─── Wrappers ──────────────────────────────────────────────────────────────

function refresh() {
	revalidatePath("/groups", "layout");
	revalidatePath("/my", "layout");
}

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export async function toggleReactionFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _toggleReaction(user, {
		messageId: str(formData, "messageId"),
		emoji: str(formData, "emoji"),
	});
	refresh();
}

export type PollFormState = { error?: string; attempt: number; sent?: number };

export async function createPollFormAction(
	prev: PollFormState,
	formData: FormData,
): Promise<PollFormState> {
	const user = await getCurrentUser();
	try {
		const { messageId } = await _createPoll(user, {
			groupId: str(formData, "groupId"),
			question: str(formData, "question"),
			options: formData.getAll("option").map(String),
			multiple: formData.get("multiple") === "on",
		});
		after(() => notifyChatMessage(messageId).then(() => undefined));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN") throw err;
		return {
			error: e.error.issues?.[0]?.message ?? e.error.message,
			attempt: prev.attempt + 1,
		};
	}
	refresh();
	return { attempt: prev.attempt + 1, sent: Date.now() };
}

export async function votePollFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _votePoll(user, {
		pollId: str(formData, "pollId"),
		optionIds: formData.getAll("optionId").map(String),
	});
	refresh();
}

export async function closePollFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _closePoll(user, { pollId: str(formData, "pollId") });
	refresh();
}

export async function startChatPhotoAction(input: {
	groupId: string;
	size: number;
}): Promise<ActionResult<{ key: string; uploadUrl: string }>> {
	const user = await getCurrentUser();
	try {
		return { ok: true, data: await _startChatPhoto(user, input) };
	} catch (err) {
		return toActionError(err);
	}
}

export async function sharePrayerFormAction(
	prev: PollFormState,
	formData: FormData,
): Promise<PollFormState> {
	const user = await getCurrentUser();
	try {
		const { id } = await _sharePrayer(user, {
			groupId: str(formData, "groupId"),
			body: str(formData, "body"),
		});
		after(() => notifyGroupPrayer(id).then(() => undefined));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN") throw err;
		return {
			error: e.error.issues?.[0]?.message ?? e.error.message,
			attempt: prev.attempt + 1,
		};
	}
	refresh();
	return { attempt: prev.attempt + 1, sent: Date.now() };
}

export async function markPrayedFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _markPrayed(user, { requestId: str(formData, "requestId") });
	refresh();
}

export async function answerPrayerFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _answerPrayer(user, {
		requestId: str(formData, "requestId"),
		note: str(formData, "note"),
		answered: str(formData, "answered") !== "false",
	});
	refresh();
}

export async function removePrayerFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removePrayer(user, { requestId: str(formData, "requestId") });
	refresh();
}
