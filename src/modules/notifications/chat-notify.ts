// Who hears about a new group chat message (docs/07 § 42–43): the group's
// active members and leaders, plus the grown-ups in the household of any
// member who's 18 or under — minus the author and anyone who muted the
// chat. Staff reading for oversight are not notified. For a church-wide
// group (the prayer group, docs/07 § 49): every adult with a church record.

import "server-only";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { chatPayload, groupPrayerPayload } from "./payload";
import { type PushSender, sendPushToUsers } from "./send";

export async function chatRecipientUserIds(
	groupId: string,
	authorUserId: string,
	now = new Date(),
): Promise<string[]> {
	const group = await db.group.findUnique({
		where: { id: groupId },
		select: { everyone: true },
	});
	if (group?.everyone) {
		// Church-wide group: the adults who joined (docs/07 § 50).
		const joined = await db.groupMember.findMany({
			where: {
				groupId,
				status: "active",
				person: {
					deletedAt: null,
					user: {
						deletedAt: null,
						id: { not: authorUserId },
						groupChatMutes: { none: { groupId } },
					},
				},
			},
			select: {
				person: { select: { birthdate: true, userId: true } },
			},
		});
		return joined
			.filter((m) => !isProtectedMinor(m.person.birthdate, now))
			.map((m) => m.person.userId)
			.filter((id): id is string => !!id);
	}
	const members = await db.groupMember.findMany({
		where: { groupId, status: "active", person: { deletedAt: null } },
		select: {
			personId: true,
			person: { select: { birthdate: true, householdId: true } },
		},
	});
	const personIds = new Set(members.map((m) => m.personId));
	const kidHouseholds = members
		.filter((m) => isProtectedMinor(m.person.birthdate, now))
		.map((m) => m.person.householdId)
		.filter((h): h is string => !!h);
	if (kidHouseholds.length) {
		const grownUps = await db.householdMember.findMany({
			where: {
				householdId: { in: kidHouseholds },
				role: { in: ["head", "spouse", "adult"] },
				person: { deletedAt: null },
			},
			select: { personId: true, person: { select: { birthdate: true } } },
		});
		for (const g of grownUps) {
			if (!isProtectedMinor(g.person.birthdate, now)) personIds.add(g.personId);
		}
	}
	const users = await db.user.findMany({
		where: {
			person: { id: { in: [...personIds] } },
			deletedAt: null,
			id: { not: authorUserId },
			groupChatMutes: { none: { groupId } },
		},
		select: { id: true },
	});
	return users.map((u) => u.id);
}

export async function notifyChatMessage(
	messageId: string,
	sender?: PushSender | null,
): Promise<{ sent: number }> {
	const m = await db.groupMessage.findFirst({
		where: { id: messageId, deletedAt: null, group: { deletedAt: null } },
		select: {
			groupId: true,
			body: true,
			imageKey: true,
			poll: { select: { id: true } },
			authorUserId: true,
			author: { select: { firstName: true, lastName: true } },
			group: { select: { name: true, everyone: true } },
		},
	});
	if (!m) return { sent: 0 };
	const userIds = await chatRecipientUserIds(m.groupId, m.authorUserId);
	const payload = chatPayload({
		// Heart City Prayer opens its own board (docs/07 § 160).
		url: m.group.everyone ? "/my/prayer/board" : undefined,
		groupId: m.groupId,
		groupName: m.group.name,
		authorName:
			`${m.author.firstName} ${m.author.lastName}`.trim() || "Someone",
		body: m.poll
			? `📊 Poll: ${m.body}`
			: m.imageKey
				? `📷 ${m.body || "Photo"}`
				: m.body,
	});
	const { sent } =
		sender === undefined
			? await sendPushToUsers(userIds, payload)
			: await sendPushToUsers(userIds, payload, sender);
	return { sent };
}

/**
 * A new prayer request on a group's Prayer tab (docs/07 § 115): the same
 * people a chat message would reach. The request's words are never in the
 * notification — only who shared one.
 */
export async function notifyGroupPrayer(
	requestId: string,
	sender?: PushSender | null,
): Promise<{ sent: number }> {
	const r = await db.groupPrayerRequest.findFirst({
		where: { id: requestId, deletedAt: null, group: { deletedAt: null } },
		select: {
			groupId: true,
			authorUserId: true,
			author: { select: { firstName: true } },
			group: { select: { name: true } },
		},
	});
	if (!r) return { sent: 0 };
	const userIds = await chatRecipientUserIds(r.groupId, r.authorUserId);
	const payload = groupPrayerPayload({
		groupId: r.groupId,
		groupName: r.group.name,
		authorName: r.author.firstName || "Someone",
	});
	const { sent } =
		sender === undefined
			? await sendPushToUsers(userIds, payload)
			: await sendPushToUsers(userIds, payload, sender);
	return { sent };
}
