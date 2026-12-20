// Reading church messages (docs/07 § 115).
// - Staff (messages.send): the sent / scheduled list with how many it
//   reached and opened (counts only — never who), and the composer's
//   choices.
// - Members: messages sent to them (their account or church record).

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getSermons } from "@/modules/media/sermons";
import {
	ATTACH_BUTTON,
	type AttachKind,
	attachHref,
	type MessageStatus,
	messageStatus,
} from "./rules";

export type MessageRow = {
	id: string;
	title: string;
	audienceLabel: string;
	attachLabel: string | null;
	byPush: boolean;
	byEmail: boolean;
	sendAt: Date;
	status: MessageStatus;
	sentBy: string;
	recipients: number;
	pushed: number;
	emailed: number;
	opened: number;
	children: number;
};

const rowSelect = {
	id: true,
	title: true,
	body: true,
	audienceLabel: true,
	attachKind: true,
	attachId: true,
	attachLabel: true,
	byPush: true,
	byEmail: true,
	sendAt: true,
	sentAt: true,
	finishedAt: true,
	canceledAt: true,
	recipientCount: true,
	pushCount: true,
	emailCount: true,
	skippedChildren: true,
	createdBy: { select: { firstName: true, lastName: true } },
} as const;

async function openedCounts(ids: string[]): Promise<Map<string, number>> {
	if (!ids.length) return new Map();
	const rows = await db.churchMessageRecipient.groupBy({
		by: ["messageId"],
		where: { messageId: { in: ids }, openedAt: { not: null } },
		_count: true,
	});
	return new Map(rows.map((r) => [r.messageId, r._count]));
}

type Raw = Awaited<
	ReturnType<typeof db.churchMessage.findFirst<{ select: typeof rowSelect }>>
>;

function toRow(m: NonNullable<Raw>, opened: number): MessageRow {
	return {
		id: m.id,
		title: m.title,
		audienceLabel: m.audienceLabel,
		attachLabel: m.attachLabel,
		byPush: m.byPush,
		byEmail: m.byEmail,
		sendAt: m.sendAt,
		status: messageStatus(m),
		sentBy: `${m.createdBy.firstName} ${m.createdBy.lastName}`.trim(),
		recipients: m.recipientCount,
		pushed: m.pushCount,
		emailed: m.emailCount,
		opened,
		children: m.skippedChildren,
	};
}

export async function listChurchMessages(user: AppUser): Promise<MessageRow[]> {
	requirePermission(user, "messages.send");
	const rows = await db.churchMessage.findMany({
		orderBy: { sendAt: "desc" },
		take: 100,
		select: rowSelect,
	});
	const opened = await openedCounts(rows.map((r) => r.id));
	return rows.map((r) => toRow(r, opened.get(r.id) ?? 0));
}

export type MessageReport = MessageRow & {
	body: string;
	attach: { label: string; href: string | null; button: string } | null;
	/** People with an account (can open it in the app). */
	withApp: number;
};

export async function getChurchMessageReport(
	user: AppUser,
	id: string,
): Promise<MessageReport | null> {
	requirePermission(user, "messages.send");
	const m = await db.churchMessage.findUnique({
		where: { id },
		select: rowSelect,
	});
	if (!m) return null;
	const [opened, withApp, attach] = await Promise.all([
		openedCounts([id]),
		db.churchMessageRecipient.count({
			where: { messageId: id, userId: { not: null } },
		}),
		attachmentFor(m.attachKind, m.attachId, m.attachLabel),
	]);
	return {
		...toRow(m, opened.get(id) ?? 0),
		body: m.body,
		attach,
		withApp,
	};
}

async function attachmentFor(
	kind: AttachKind,
	id: string | null,
	label: string | null,
) {
	if (kind === "none" || !id) return null;
	const slug =
		kind === "page"
			? (
					await db.churchPage.findFirst({
						where: { id, deletedAt: null },
						select: { slug: true },
					})
				)?.slug
			: null;
	return {
		label: label ?? "",
		href: kind === "page" && !slug ? null : attachHref(kind, id, slug),
		button: ATTACH_BUTTON[kind],
	};
}

// ─── The composer's choices ────────────────────────────────────────────────

export type Choice = { id: string; label: string };

export type ComposerChoices = {
	lists: Choice[];
	groups: Choice[];
	teams: Choice[];
	registrations: Choice[];
	pages: Choice[];
	events: Choice[];
	sermons: Choice[];
};

export async function composerChoices(
	user: AppUser,
	now = new Date(),
): Promise<ComposerChoices> {
	requirePermission(user, "messages.send");
	const [lists, groups, teams, regs, pages, events, sermons] =
		await Promise.all([
			can(user, "lists.read")
				? db.savedList.findMany({
						where: { deletedAt: null },
						orderBy: { name: "asc" },
						select: { id: true, name: true },
					})
				: [],
			db.group.findMany({
				where: { deletedAt: null },
				orderBy: { name: "asc" },
				select: { id: true, name: true },
			}),
			db.ministry.findMany({
				where: { isActive: true },
				orderBy: { name: "asc" },
				select: { id: true, name: true },
			}),
			db.registration.findMany({
				where: { archivedAt: null },
				orderBy: { createdAt: "desc" },
				take: 100,
				select: { id: true, name: true, event: { select: { name: true } } },
			}),
			db.churchPage.findMany({
				where: { deletedAt: null, visibility: { not: "private" } },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
				take: 100,
				select: { id: true, title: true },
			}),
			db.event.findMany({
				where: {
					deletedAt: null,
					startsAt: {
						gte: now,
						lte: new Date(now.getTime() + 120 * 86_400_000),
					},
				},
				orderBy: { startsAt: "asc" },
				take: 100,
				select: { id: true, name: true, startsAt: true },
			}),
			getSermons().catch(() => ({ videos: [], ok: false })),
		]);
	const day = (d: Date) =>
		d.toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			timeZone: "America/Chicago",
		});
	return {
		lists: lists.map((l) => ({ id: l.id, label: l.name })),
		groups: groups.map((g) => ({ id: g.id, label: g.name })),
		teams: teams.map((t) => ({ id: t.id, label: t.name })),
		registrations: regs.map((r) => ({
			id: r.id,
			label: r.name || r.event?.name || "Sign-up",
		})),
		pages: pages.map((p) => ({ id: p.id, label: p.title })),
		events: events.map((e) => ({
			id: e.id,
			label: `${e.name} · ${day(e.startsAt)}`,
		})),
		sermons: sermons.videos
			.slice(0, 20)
			.map((v) => ({ id: v.id, label: v.title })),
	};
}

// ─── Members ───────────────────────────────────────────────────────────────

function mineWhere(user: AppUser) {
	return {
		OR: [
			{ userId: user.id },
			...(user.personId ? [{ personId: user.personId }] : []),
		],
	};
}

export type MyMessage = {
	id: string;
	title: string;
	body: string;
	sentAt: Date;
	attach: { label: string; href: string | null; button: string } | null;
	/** A leader looking at it without being sent it. */
	preview: boolean;
};

/** A message sent to this person (staff may also look at any message). */
export async function getMyMessage(
	user: AppUser,
	id: string,
): Promise<MyMessage | null> {
	const m = await db.churchMessage.findFirst({
		where: { id, canceledAt: null },
		select: {
			id: true,
			title: true,
			body: true,
			sendAt: true,
			sentAt: true,
			attachKind: true,
			attachId: true,
			attachLabel: true,
		},
	});
	if (!m) return null;
	const mine =
		!!m.sentAt &&
		(await db.churchMessageRecipient.count({
			where: { messageId: id, ...mineWhere(user) },
		})) > 0;
	const staff = can(user, "messages.send");
	if (!mine && !staff) return null;
	return {
		id: m.id,
		title: m.title,
		body: m.body,
		sentAt: m.sentAt ?? m.sendAt,
		attach: await attachmentFor(m.attachKind, m.attachId, m.attachLabel),
		preview: !mine,
	};
}

export type MyMessageRow = {
	id: string;
	title: string;
	body: string;
	sentAt: Date;
	opened: boolean;
};

/** Newest messages sent to this person. */
export async function listMyMessages(
	user: AppUser,
	take = 20,
): Promise<MyMessageRow[]> {
	const rows = await db.churchMessageRecipient.findMany({
		where: {
			...mineWhere(user),
			message: { sentAt: { not: null }, canceledAt: null },
		},
		orderBy: { message: { sentAt: "desc" } },
		take: take * 2,
		select: {
			openedAt: true,
			message: { select: { id: true, title: true, body: true, sentAt: true } },
		},
	});
	const seen = new Set<string>();
	const out: MyMessageRow[] = [];
	for (const r of rows) {
		if (seen.has(r.message.id)) continue;
		seen.add(r.message.id);
		out.push({
			id: r.message.id,
			title: r.message.title,
			body: r.message.body,
			sentAt: r.message.sentAt as Date,
			opened: !!r.openedAt,
		});
	}
	return out.slice(0, take);
}

/** Unopened messages, for the bell's number. */
export async function countMyUnopenedMessages(user: AppUser): Promise<number> {
	const rows = await db.churchMessageRecipient.findMany({
		where: {
			...mineWhere(user),
			openedAt: null,
			message: { sentAt: { not: null }, canceledAt: null },
		},
		select: { messageId: true },
		take: 50,
	});
	return new Set(rows.map((r) => r.messageId)).size;
}
