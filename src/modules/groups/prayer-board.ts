// Heart City Prayer — the church-wide prayer message board (docs/07 § 160).
// Not a group: no settings, roster, events or resources. Any adult with a
// church record opens it, reads, shares a request and taps 🙏 to let someone
// know they're praying. People who turn alerts on hear about new requests,
// and the person who shared hears when someone prays for them. It is stored
// on the church-wide `groups` row (`everyone`) so the chat, reports and
// alerts underneath are shared with group chat.

import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { _setChatMuted } from "@/modules/notifications/actions";
import { clip } from "@/modules/notifications/payload";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import { isAdultWithRecord } from "./chat-access";
import { _joinChurchChat } from "./chat-actions";
import { type GroupChat, getGroupChat } from "./chat-queries";
import { ensureChurchPrayerGroup } from "./church-prayer";

export { PRAYER_BOARD_PATH } from "./prayer-board-path";

import { PRAYER_BOARD_PATH } from "./prayer-board-path";
export const PRAYING = "🙏";

/** The board's group id (made again if missing). */
export async function prayerBoardId(): Promise<string | null> {
	await ensureChurchPrayerGroup();
	const g = await db.group.findFirst({
		where: { everyone: true, deletedAt: null },
		orderBy: { createdAt: "asc" },
		select: { id: true },
	});
	return g?.id ?? null;
}

export type PrayerBoard =
	| { state: "missing" }
	/** 18 and under: kept out. */
	| { state: "adults_only"; name: string }
	/** Signed in with no church record: type your name first. */
	| { state: "needs_record"; groupId: string; name: string }
	| {
			state: "open";
			groupId: string;
			name: string;
			description: string | null;
			/** Gets alerts for new requests (joined and not muted). */
			alerts: boolean;
			chat: GroupChat;
	  };

export async function getPrayerBoard(
	user: AppUser,
	now = new Date(),
): Promise<PrayerBoard> {
	const id = await prayerBoardId();
	if (!id) return { state: "missing" };
	const g = await db.group.findUniqueOrThrow({
		where: { id },
		select: { name: true, description: true },
	});
	if (!user.personId) {
		return { state: "needs_record", groupId: id, name: g.name };
	}
	if (!(await isAdultWithRecord(user.personId, now))) {
		return { state: "adults_only", name: g.name };
	}
	const chat = await getGroupChat(user, id, now);
	if (!chat || !("messages" in chat)) {
		return { state: "adults_only", name: g.name };
	}
	const joined = await db.groupMember.count({
		where: { groupId: id, personId: user.personId, status: "active" },
	});
	return {
		state: "open",
		groupId: id,
		name: g.name,
		description: g.description,
		alerts: joined > 0 && !chat.muted,
		chat: { ...chat, messages: [...chat.messages].reverse() },
	};
}

/** Leader-app settings page numbers. */
export async function getPrayerBoardSettings(user: AppUser, now = new Date()) {
	requirePermission(user, "group.manage");
	const id = await prayerBoardId();
	if (!id) throw new NotFoundError("Group", "church-prayer");
	const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
	const [g, alerts, muted, posts, reports] = await Promise.all([
		db.group.findUniqueOrThrow({
			where: { id },
			select: { id: true, name: true, description: true },
		}),
		db.groupMember.count({
			where: { groupId: id, status: "active", person: { deletedAt: null } },
		}),
		db.groupChatMute.count({ where: { groupId: id } }),
		db.groupMessage.count({
			where: { groupId: id, deletedAt: null, createdAt: { gte: since } },
		}),
		db.groupMessageReport.count({
			where: { resolvedAt: null, message: { groupId: id } },
		}),
	]);
	return {
		...g,
		alerts: Math.max(0, alerts - muted),
		postsLast30: posts,
		openReports: reports,
	};
}

const settingsSchema = z.object({
	name: z.string().trim().min(2, "Give it a name.").max(80),
	description: z.string().trim().max(500).optional(),
});

/** Rename the board or change the line under its name. */
export async function _updatePrayerBoard(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = settingsSchema.parse(input);
	requirePermission(user, "group.manage");
	const id = await prayerBoardId();
	if (!id) throw new NotFoundError("Group", "church-prayer");
	await db.group.update({
		where: { id },
		data: { name: f.name, description: f.description || null },
	});
	await audit({
		actorUserId: user.id,
		action: "prayer_board.updated",
		entityType: "Group",
		entityId: id,
		metadata: { name: f.name },
	});
}

/**
 * Tell the person who shared a request that someone is praying for them.
 * Names the one praying, never repeats the request. Children never get one
 * (they can't post here anyway).
 */
export async function notifyPraying(
	messageId: string,
	prayerUserId: string,
	sender?: PushSender | null,
	now = new Date(),
): Promise<{ sent: number }> {
	const [m, who] = await Promise.all([
		db.groupMessage.findFirst({
			where: { id: messageId, deletedAt: null, group: { everyone: true } },
			select: {
				authorUserId: true,
				author: {
					select: {
						deletedAt: true,
						person: { select: { birthdate: true } },
					},
				},
			},
		}),
		db.user.findUnique({
			where: { id: prayerUserId },
			select: { firstName: true },
		}),
	]);
	if (!m || m.authorUserId === prayerUserId || m.author.deletedAt) {
		return { sent: 0 };
	}
	if (m.author.person && isProtectedMinor(m.author.person.birthdate, now)) {
		return { sent: 0 };
	}
	const name = who?.firstName?.trim() || "Someone";
	const r = await sendPushToUsers(
		[m.authorUserId],
		{
			title: "🙏 Someone is praying for you",
			body: clip(`${name} is praying for your request.`, 160),
			url: PRAYER_BOARD_PATH,
			tag: `prayer-praying-${messageId}`,
		},
		sender,
	);
	return { sent: r.sent };
}

/**
 * Alerts for new requests. On = on the board's list (joined) and not muted;
 * off = muted (they keep reading, posting and praying).
 */
export async function _setPrayerAlerts(
	user: AppUser,
	on: boolean,
): Promise<void> {
	const groupId = await prayerBoardId();
	if (!groupId) return;
	if (on) {
		if (user.personId) {
			const joined = await db.groupMember.count({
				where: { groupId, personId: user.personId, status: "active" },
			});
			if (!joined) await _joinChurchChat(user, { groupId });
		}
		await _setChatMuted(user, { groupId, muted: false });
	} else {
		await _setChatMuted(user, { groupId, muted: true });
	}
}
