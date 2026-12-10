// Reading a group's chat (docs/07 § 42). Staff reading a chat they're not
// part of (group.chat_oversee) is written to the audit log each time.

import "server-only";
import { audit } from "@/lib/audit/log";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { loadChatAccess } from "./chat-access";
import { type ChatAccess, canRemoveMessage } from "./chat-rules";

export type ChatMessageRow = {
	id: string;
	authorName: string;
	mine: boolean;
	createdAt: Date;
	/** Null when removed (staff still see the original text). */
	body: string | null;
	removed: boolean;
	removedText: string | null;
	canRemove: boolean;
	openReports: number;
	reportedByMe: boolean;
};

export type GroupChat = {
	groupId: string;
	groupName: string;
	access: ChatAccess;
	messages: ChatMessageRow[];
	/** This user muted app notifications for this chat. */
	muted: boolean;
};

const LIMIT = 150;

export async function getGroupChat(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<GroupChat | { groupName: string; access: ChatAccess } | null> {
	const loaded = await loadChatAccess(user, groupId, now);
	if (!loaded) return null;
	const { access, groupName } = loaded;
	if (!access.read) return { groupName, access };
	// One log entry per staff visit: the page refreshes itself every 15 s,
	// so skip if this person was logged reading this chat in the last 30 min.
	const recentlyLogged =
		access.oversight &&
		(await db.auditLog.count({
			where: {
				actorUserId: user.id,
				action: "group.chat_viewed",
				entityId: groupId,
				createdAt: { gte: new Date(now.getTime() - 30 * 60 * 1000) },
			},
		})) > 0;
	if (access.oversight && !recentlyLogged) {
		await audit({
			actorUserId: user.id,
			action: "group.chat_viewed",
			entityType: "Group",
			entityId: groupId,
		});
	}
	const muted =
		(await db.groupChatMute.count({
			where: { groupId, userId: user.id },
		})) > 0;
	const rows = await db.groupMessage.findMany({
		where: { groupId },
		orderBy: { createdAt: "desc" },
		take: LIMIT,
		select: {
			id: true,
			authorUserId: true,
			body: true,
			createdAt: true,
			deletedAt: true,
			author: { select: { firstName: true, lastName: true, email: true } },
			reports: {
				select: { reporterUserId: true, resolvedAt: true },
			},
		},
	});
	return {
		groupId,
		groupName,
		access,
		muted,
		messages: rows.reverse().map((m) => {
			const name = `${m.author.firstName} ${m.author.lastName}`.trim();
			return {
				id: m.id,
				authorName: name || m.author.email,
				mine: m.authorUserId === user.id,
				createdAt: m.createdAt,
				body: m.deletedAt ? null : m.body,
				removed: !!m.deletedAt,
				removedText: m.deletedAt && access.staff ? m.body : null,
				canRemove: !m.deletedAt && canRemoveMessage(access, m, user.id),
				// Leaders and staff see that a message was reported.
				openReports: access.moderate
					? m.reports.filter((r) => !r.resolvedAt).length
					: 0,
				reportedByMe: m.reports.some((r) => r.reporterUserId === user.id),
			};
		}),
	};
}
