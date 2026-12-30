// Group chat actions (docs/07 § 42).
// - Post: people in the group; in a group with anyone 18 or under, only its
//   leaders (chat-rules.ts).
// - Remove: your own message; any message as a group leader or with
//   group.chat_oversee (admin + staff). Removed text stays in the database
//   for staff, hidden from everyone else. Audited.
// - Report: anyone who can read the chat. Staff get an email (when email
//   is on) and see it flagged in the chat. Audited.
// - Resolve a report: group.chat_oversee. Audited.
// - Join / leave the church-wide prayer group (docs/07 § 50): any adult
//   (group.join for yourself). Someone with no church record yet types
//   their name first and gets a Visitor record (people.create_self).

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { siteOrigin } from "@/lib/site-origin";
import { headObject } from "@/lib/storage/s3";
import { notifyChatMessage } from "@/modules/notifications/chat-notify";
import { _createMyRecord } from "@/modules/people/self-record";
import { fireLater } from "@/modules/workflows/triggers";
import { _leaveGroup } from "./actions";
import { isAdultWithRecord, loadChatAccess } from "./chat-access";
import {
	canRemoveMessage,
	isChatPhotoKey,
	MAX_CHAT_PHOTO_BYTES,
	MAX_MESSAGE_LENGTH,
} from "./chat-rules";

const postSchema = z
	.object({
		groupId: z.string().min(1),
		body: z
			.string()
			.trim()
			.max(MAX_MESSAGE_LENGTH, "Messages can be up to 2,000 characters."),
		/** A photo already uploaded with startChatPhoto (docs/07 § 115). */
		imageKey: z.preprocess(
			(v) => (v === "" || v == null ? undefined : v),
			z.string().max(200).optional(),
		),
	})
	.refine((f) => f.body.length > 0 || !!f.imageKey, {
		message: "Write a message first.",
		path: ["body"],
	});
const messageIdSchema = z.object({ messageId: z.string().min(1) });
const reportSchema = z.object({
	messageId: z.string().min(1),
	reason: z
		.preprocess(
			(v) => (v === "" || v == null ? undefined : v),
			z.string().trim().max(500).optional(),
		)
		.optional(),
});

/** A chat photo must be this group's, a JPEG, and not too big. */
async function checkChatPhoto(
	key: string,
	groupId: string,
	head: typeof headObject,
) {
	const bad = () =>
		new ValidationError("That photo didn't upload. Try again.", []);
	if (!isChatPhotoKey(key, groupId)) throw bad();
	const stored = await head(key);
	if (
		!stored ||
		stored.size <= 0 ||
		stored.size > MAX_CHAT_PHOTO_BYTES ||
		stored.contentType !== "image/jpeg"
	) {
		throw bad();
	}
	if (await db.groupMessage.findFirst({ where: { imageKey: key } })) {
		throw bad();
	}
}

async function requireMessage(messageId: string) {
	const m = await db.groupMessage.findFirst({
		where: { id: messageId, group: { deletedAt: null } },
		select: {
			id: true,
			groupId: true,
			authorUserId: true,
			deletedAt: true,
			body: true,
		},
	});
	if (!m) throw new NotFoundError("GroupMessage", messageId);
	return m;
}

export async function _postMessage(
	user: AppUser,
	input: unknown,
	now = new Date(),
	head: typeof headObject = headObject,
): Promise<{ id: string }> {
	const f = postSchema.parse(input);
	const chat = await loadChatAccess(user, f.groupId, now);
	if (!chat) throw new NotFoundError("Group", f.groupId);
	if (!chat.access.post) {
		throw new ForbiddenError(
			chat.access.youth
				? "Only leaders post in this group."
				: "Only people in this group can post.",
		);
	}
	if (f.imageKey) await checkChatPhoto(f.imageKey, f.groupId, head);
	return db.groupMessage.create({
		data: {
			groupId: f.groupId,
			authorUserId: user.id,
			body: f.body,
			imageKey: f.imageKey ?? null,
		},
		select: { id: true },
	});
}

export async function _removeMessage(user: AppUser, input: unknown) {
	const { messageId } = messageIdSchema.parse(input);
	const m = await requireMessage(messageId);
	const chat = await loadChatAccess(user, m.groupId);
	if (!chat || !canRemoveMessage(chat.access, m, user.id)) {
		throw new ForbiddenError("You can't remove this message.");
	}
	if (m.deletedAt) return;
	await db.$transaction(async (tx) => {
		await tx.groupMessage.update({
			where: { id: m.id },
			data: { deletedAt: new Date(), deletedByUserId: user.id },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.message_removed",
				entityType: "Group",
				entityId: m.groupId,
				metadata: { messageId: m.id, own: m.authorUserId === user.id },
			},
			tx,
		);
	});
}

export async function _reportMessage(user: AppUser, input: unknown) {
	const f = reportSchema.parse(input);
	const m = await requireMessage(f.messageId);
	const chat = await loadChatAccess(user, m.groupId);
	if (!chat?.access.read) throw new NotFoundError("GroupMessage", m.id);
	await db.$transaction(async (tx) => {
		await tx.groupMessageReport.upsert({
			where: {
				messageId_reporterUserId: { messageId: m.id, reporterUserId: user.id },
			},
			create: {
				messageId: m.id,
				reporterUserId: user.id,
				reason: f.reason ?? null,
			},
			update: { reason: f.reason ?? null, resolvedAt: null },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.message_reported",
				entityType: "Group",
				entityId: m.groupId,
				metadata: { messageId: m.id },
			},
			tx,
		);
	});
	if (emailEnabled()) {
		const origin = await siteOrigin();
		const groupName = chat.groupName;
		after(async () => {
			const staff = await db.user.findMany({
				where: { role: { in: ["admin", "staff"] }, deletedAt: null },
				select: { email: true },
			});
			for (const s of staff) {
				await sendEmail({
					to: s.email,
					subject: `A message was reported in ${groupName}`,
					text: `Someone reported a message in the ${groupName} group chat.${f.reason ? `\n\nTheir reason: ${f.reason}` : ""}\n\nOpen the chat: ${origin}/groups/${m.groupId}/chat\n\n— Heart City Church`,
				});
			}
		});
	}
}

export async function _resolveReports(user: AppUser, input: unknown) {
	const { messageId } = messageIdSchema.parse(input);
	requirePermission(user, "group.chat_oversee");
	const m = await requireMessage(messageId);
	await db.$transaction(async (tx) => {
		await tx.groupMessageReport.updateMany({
			where: { messageId: m.id, resolvedAt: null },
			data: { resolvedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.report_resolved",
				entityType: "Group",
				entityId: m.groupId,
				metadata: { messageId: m.id },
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

export type ChatFormState = { error?: string; attempt: number; sent?: number };

export async function postMessageFormAction(
	prev: ChatFormState,
	formData: FormData,
): Promise<ChatFormState> {
	const user = await getCurrentUser();
	try {
		const { id } = await _postMessage(user, {
			groupId: str(formData, "groupId"),
			body: str(formData, "body"),
			imageKey: str(formData, "imageKey"),
		});
		// App notifications go out after the reply (docs/07 § 43).
		after(() => notifyChatMessage(id).then(() => undefined));
		// Sharing on Heart City Prayer turns its alerts on the first time, so
		// you hear when people reply (docs/07 § 160). Muting stays muted.
		await autoJoinBoard(user, str(formData, "groupId"));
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

async function autoJoinBoard(user: AppUser, groupId: string) {
	if (!user.personId) return;
	const g = await db.group.findFirst({
		where: { id: groupId, everyone: true, deletedAt: null },
		select: {
			members: { where: { personId: user.personId }, select: { id: true } },
		},
	});
	if (!g || g.members.length) return;
	await _joinChurchChat(user, { groupId }).catch(() => undefined);
}

export async function removeMessageFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removeMessage(user, { messageId: str(formData, "messageId") });
	refresh();
}

export async function reportMessageFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _reportMessage(user, {
		messageId: str(formData, "messageId"),
		reason: str(formData, "reason"),
	});
	refresh();
}

export async function resolveReportsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _resolveReports(user, { messageId: str(formData, "messageId") });
	refresh();
}

// ─── The church-wide prayer group: join / leave ────────────────────────────

const joinChurchChatSchema = z.object({ groupId: z.string().min(1) });

async function requireChurchWide(groupId: string) {
	const g = await db.group.findFirst({
		where: { id: groupId, deletedAt: null, everyone: true },
		select: { id: true },
	});
	if (!g) throw new NotFoundError("Group", groupId);
}

/**
 * Join a church-wide group (the prayer group). Adults only; no leader
 * approval. With no church record yet, `record` (first/last name, phone)
 * makes a Visitor record first.
 */
export async function _joinChurchChat(
	user: AppUser,
	input: unknown,
	record?: unknown,
	now = new Date(),
): Promise<{ personId: string }> {
	const { groupId } = joinChurchChatSchema.parse(input);
	await requireChurchWide(groupId);
	const personId =
		user.personId ?? (await _createMyRecord(user, record, "church-chat"));
	requirePermission({ ...user, personId }, "group.join", {
		personIds: [personId],
		familyPersonIds: [personId],
	});
	if (!(await isAdultWithRecord(personId, now))) {
		throw new ConflictError("The prayer group is for adults 18 and over.");
	}
	let joined = false;
	await db.$transaction(async (tx) => {
		const existing = await tx.groupMember.findUnique({
			where: { groupId_personId: { groupId, personId } },
			select: { id: true, status: true },
		});
		if (existing?.status === "active") return;
		joined = true;
		if (existing) {
			await tx.groupMember.update({
				where: { id: existing.id },
				data: { status: "active", joinedAt: new Date() },
			});
		} else {
			await tx.groupMember.create({
				data: {
					groupId,
					personId,
					role: "member",
					status: "active",
					addedByUserId: user.id,
					joinedAt: new Date(),
				},
			});
		}
		await audit(
			{
				actorUserId: user.id,
				action: "group.joined",
				entityType: "Group",
				entityId: groupId,
				metadata: { personIds: [personId], churchWide: true },
			},
			tx,
		);
	});
	if (joined)
		fireLater({ kind: "group_joined", groupId, personIds: [personId] });
	return { personId };
}

export async function joinChurchChatFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = str(formData, "groupId");
	// Joined (or not): back to the Heart City Prayer board (docs/07 § 160).
	const to = "/my/prayer/board";
	let msg: string | null = null;
	try {
		await _joinChurchChat(
			user,
			{ groupId },
			user.personId
				? undefined
				: {
						firstName: str(formData, "firstName"),
						lastName: str(formData, "lastName"),
						phone: str(formData, "phone"),
					},
		);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	refresh();
	redirect(msg ? `${to}?msg=${encodeURIComponent(msg)}` : to);
}

export async function leaveChurchChatFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = str(formData, "groupId");
	await requireChurchWide(groupId);
	if (user.personId) {
		await _leaveGroup(user, { groupId, personId: user.personId });
	}
	refresh();
	redirect("/my/prayer/board");
}
