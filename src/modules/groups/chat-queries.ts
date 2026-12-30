// Reading a group's chat (docs/07 § 42). Staff reading a chat they're not
// part of (group.chat_oversee) is written to the audit log each time.

import "server-only";
import { audit } from "@/lib/audit/log";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { signedImageUrls } from "@/lib/storage/image-url";
import { isAdultWithRecord, loadChatAccess } from "./chat-access";
import {
	type ChatAccess,
	canChangePrayer,
	canRemoveMessage,
	type PollResult,
	pollResults,
	reactionSummary,
} from "./chat-rules";
import { ensureChurchPrayerGroup } from "./church-prayer";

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
	/** Signed link to the photo (docs/07 § 115), or null. */
	imageUrl: string | null;
	reactions: { emoji: string; count: number; mine: boolean }[];
	poll: ChatPoll | null;
};

export type ChatPoll = {
	id: string;
	multiple: boolean;
	closed: boolean;
	voters: number;
	voted: boolean;
	options: PollResult[];
	/** The person who asked, a group leader or staff. */
	canClose: boolean;
};

export type GroupChat = {
	groupId: string;
	groupName: string;
	/** The church-wide prayer group (docs/07 § 49). */
	churchWide: boolean;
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
): Promise<
	| GroupChat
	| { groupName: string; churchWide: boolean; access: ChatAccess }
	| null
> {
	const loaded = await loadChatAccess(user, groupId, now);
	if (!loaded) return null;
	const { access, groupName, churchWide } = loaded;
	if (!access.read) return { groupName, churchWide, access };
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
			imageKey: true,
			reports: {
				select: { reporterUserId: true, resolvedAt: true },
			},
			reactions: { select: { emoji: true, userId: true } },
			poll: {
				select: {
					id: true,
					multiple: true,
					closedAt: true,
					options: {
						orderBy: { position: "asc" },
						select: { id: true, label: true },
					},
					votes: { select: { optionId: true, userId: true } },
				},
			},
		},
	});
	const photos = await signedImageUrls(
		rows.filter((m) => !m.deletedAt).map((m) => m.imageKey),
	);
	return {
		groupId,
		groupName,
		churchWide,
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
				imageUrl:
					!m.deletedAt && m.imageKey ? (photos.get(m.imageKey) ?? null) : null,
				reactions: m.deletedAt ? [] : reactionSummary(m.reactions, user.id),
				poll:
					m.poll && !m.deletedAt
						? {
								id: m.poll.id,
								multiple: m.poll.multiple,
								closed: !!m.poll.closedAt,
								...pollResults(m.poll.options, m.poll.votes, user.id),
								canClose:
									!m.poll.closedAt &&
									(access.moderate || m.authorUserId === user.id),
							}
						: null,
			};
		}),
	};
}

export type ChurchChatCard = {
	groupId: string;
	name: string;
	description: string | null;
	/** On the alerts list (Heart City Prayer board, docs/07 § 160). */
	joined: boolean;
	/** No church record yet: joining asks for their name first. */
	needsRecord: boolean;
	/** How many people have joined. */
	memberCount: number;
	/** Newest first, at most two, removed left out; empty with no record. */
	recent: { id: string; authorName: string; body: string; createdAt: Date }[];
};

/**
 * The Heart City Prayer board (docs/07 §§ 49–50, 160) for the members
 * Home and Prayer pages: shown to every adult (and to accounts with no
 * record yet, who type their name first). Children never see it. Adults
 * with a record see the newest requests without joining.
 */
export async function listChurchChats(
	user: AppUser,
	now = new Date(),
): Promise<ChurchChatCard[]> {
	if (user.personId && !(await isAdultWithRecord(user.personId, now))) {
		return [];
	}
	const me = user.personId;
	await ensureChurchPrayerGroup();
	const groups = await db.group.findMany({
		where: { everyone: true, deletedAt: null },
		orderBy: { createdAt: "asc" },
		select: {
			id: true,
			name: true,
			description: true,
			_count: {
				select: {
					members: {
						where: { status: "active", person: { deletedAt: null } },
					},
				},
			},
			members: {
				where: { personId: me ?? "-", status: "active" },
				select: { id: true },
			},
			messages: {
				where: { deletedAt: null },
				orderBy: { createdAt: "desc" },
				take: 2,
				select: {
					id: true,
					body: true,
					createdAt: true,
					author: { select: { firstName: true, lastName: true } },
				},
			},
		},
	});
	return groups.map((g) => {
		const joined = !!me && g.members.length > 0;
		return {
			groupId: g.id,
			name: g.name,
			description: g.description,
			joined,
			needsRecord: !me,
			memberCount: g._count.members,
			recent: me
				? g.messages.map((m) => ({
						id: m.id,
						authorName:
							`${m.author.firstName} ${m.author.lastName}`.trim() || "Someone",
						body: m.body || "📷 Photo",
						createdAt: m.createdAt,
					}))
				: [],
		};
	});
}

/** Is this the church-wide prayer group (or another `everyone` group)? */
export async function isChurchWideGroup(groupId: string): Promise<boolean> {
	const g = await db.group.findFirst({
		where: { id: groupId, deletedAt: null },
		select: { everyone: true },
	});
	return !!g?.everyone;
}

// ─── Group prayer requests (docs/07 § 115) ─────────────────────────────────

export type GroupPrayerRow = {
	id: string;
	authorName: string;
	mine: boolean;
	body: string;
	createdAt: Date;
	answeredAt: Date | null;
	answerNote: string | null;
	prayedCount: number;
	prayedByMe: boolean;
	canChange: boolean;
};

export type GroupPrayer = {
	groupId: string;
	groupName: string;
	churchWide: boolean;
	access: ChatAccess;
	open: GroupPrayerRow[];
	answered: GroupPrayerRow[];
};

/**
 * A group's Prayer tab: the same people who read its chat read these
 * (staff reading for oversight are logged, like the chat).
 */
export async function getGroupPrayer(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<GroupPrayer | null> {
	const loaded = await loadChatAccess(user, groupId, now);
	if (!loaded?.access.read) return null;
	const { access, groupName, churchWide } = loaded;
	if (access.oversight) {
		const recent = await db.auditLog.count({
			where: {
				actorUserId: user.id,
				action: "group.prayer_viewed",
				entityId: groupId,
				createdAt: { gte: new Date(now.getTime() - 30 * 60 * 1000) },
			},
		});
		if (!recent) {
			await audit({
				actorUserId: user.id,
				action: "group.prayer_viewed",
				entityType: "Group",
				entityId: groupId,
			});
		}
	}
	const rows = await db.groupPrayerRequest.findMany({
		where: { groupId, deletedAt: null },
		orderBy: { createdAt: "desc" },
		take: 100,
		select: {
			id: true,
			authorUserId: true,
			body: true,
			createdAt: true,
			answeredAt: true,
			answerNote: true,
			author: { select: { firstName: true, lastName: true } },
			marks: { select: { userId: true } },
		},
	});
	const list = rows.map((r) => ({
		id: r.id,
		authorName:
			`${r.author.firstName} ${r.author.lastName}`.trim() || "Someone",
		mine: r.authorUserId === user.id,
		body: r.body,
		createdAt: r.createdAt,
		answeredAt: r.answeredAt,
		answerNote: r.answerNote,
		prayedCount: r.marks.length,
		prayedByMe: r.marks.some((m) => m.userId === user.id),
		canChange: canChangePrayer(access, r, user.id),
	}));
	return {
		groupId,
		groupName,
		churchWide,
		access,
		open: list.filter((r) => !r.answeredAt),
		answered: list.filter((r) => r.answeredAt),
	};
}
