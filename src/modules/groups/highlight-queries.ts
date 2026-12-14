// What's new in a group (docs/07 § 89), for the members app: the leader's
// update, the last chat message and the next meeting. Each function checks
// who's asking itself:
// - getMyGroupHighlights: only groups the user is in (active).
// - getGroupUpdate / recentChatMessages: only people who can read the
//   group's chat (members, their families' grown-ups, its leaders, staff
//   oversight) — the same people who see everything inside the group.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { loadChatAccess } from "./chat-access";
import { churchTodayKey } from "./queries";
import { activeUpdate, type GroupUpdate } from "./update-rules";

export type ChatPreview = {
	id: string;
	authorName: string;
	mine: boolean;
	body: string;
	createdAt: Date;
};

export type NextMeeting = {
	id: string;
	name: string;
	startsAt: Date;
	canceled: boolean;
};

export type GroupHighlight = {
	groupName: string;
	update: GroupUpdate | null;
	lastMessage: ChatPreview | null;
	nextMeeting: NextMeeting | null;
};

function name(u: { firstName: string; lastName: string; email?: string }) {
	return `${u.firstName} ${u.lastName}`.trim() || u.email || "Someone";
}

const updateSelect = {
	updateText: true,
	updatePostedAt: true,
	updateUntil: true,
	updateBy: { select: { firstName: true, lastName: true } },
} as const;

function toUpdate(
	g: {
		updateText: string | null;
		updatePostedAt: Date | null;
		updateUntil: Date | null;
		updateBy: { firstName: string; lastName: string } | null;
	},
	todayKey: string,
) {
	return activeUpdate(
		{ ...g, byName: g.updateBy ? name(g.updateBy) : null },
		todayKey,
	);
}

/** Highlights for every group this person is in (not ones they asked to join). */
export async function getMyGroupHighlights(
	user: AppUser,
	now = new Date(),
): Promise<Map<string, GroupHighlight>> {
	const out = new Map<string, GroupHighlight>();
	if (!user.personId) return out;
	const groups = await db.group.findMany({
		where: {
			deletedAt: null,
			everyone: false,
			members: { some: { personId: user.personId, status: "active" } },
		},
		select: { id: true, name: true, ...updateSelect },
	});
	if (groups.length === 0) return out;
	const ids = groups.map((g) => g.id);
	const [todayKey, messages, meetings] = await Promise.all([
		churchTodayKey(now),
		db.groupMessage.findMany({
			where: { groupId: { in: ids }, deletedAt: null },
			orderBy: { createdAt: "desc" },
			distinct: ["groupId"],
			select: {
				id: true,
				groupId: true,
				body: true,
				createdAt: true,
				authorUserId: true,
				author: { select: { firstName: true, lastName: true, email: true } },
			},
		}),
		db.groupEvent.findMany({
			where: { groupId: { in: ids }, deletedAt: null, endsAt: { gte: now } },
			orderBy: { startsAt: "asc" },
			distinct: ["groupId"],
			select: {
				id: true,
				groupId: true,
				name: true,
				startsAt: true,
				canceledAt: true,
			},
		}),
	]);
	for (const g of groups) {
		const m = messages.find((x) => x.groupId === g.id);
		const e = meetings.find((x) => x.groupId === g.id);
		out.set(g.id, {
			groupName: g.name,
			update: toUpdate(g, todayKey),
			lastMessage: m
				? {
						id: m.id,
						authorName: name(m.author),
						mine: m.authorUserId === user.id,
						body: m.body,
						createdAt: m.createdAt,
					}
				: null,
			nextMeeting: e
				? {
						id: e.id,
						name: e.name,
						startsAt: e.startsAt,
						canceled: !!e.canceledAt,
					}
				: null,
		});
	}
	return out;
}

/** The leader's update, for people who can read the group's chat. */
export async function getGroupUpdate(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<GroupUpdate | null> {
	const chat = await loadChatAccess(user, groupId, now);
	if (!chat?.access.read) return null;
	const g = await db.group.findFirst({
		where: { id: groupId, deletedAt: null },
		select: updateSelect,
	});
	return g ? toUpdate(g, await churchTodayKey(now)) : null;
}

/** The last few chat messages, oldest first, for the group page preview. */
export async function recentChatMessages(
	user: AppUser,
	groupId: string,
	take = 3,
	now = new Date(),
): Promise<ChatPreview[] | null> {
	const chat = await loadChatAccess(user, groupId, now);
	if (!chat?.access.read) return null;
	// Staff reading someone else's chat do so in the full chat page, where
	// it's logged (docs/07 § 42) — not in this preview.
	if (chat.access.oversight) return null;
	const rows = await db.groupMessage.findMany({
		where: { groupId, deletedAt: null },
		orderBy: { createdAt: "desc" },
		take,
		select: {
			id: true,
			body: true,
			createdAt: true,
			authorUserId: true,
			author: { select: { firstName: true, lastName: true, email: true } },
		},
	});
	return rows.reverse().map((m) => ({
		id: m.id,
		authorName: name(m.author),
		mine: m.authorUserId === user.id,
		body: m.body,
		createdAt: m.createdAt,
	}));
}
