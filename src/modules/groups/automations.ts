// Group automations (docs/07 § 44):
// - Tag on join: a group can give everyone who joins a tag. It comes off
//   when they leave — unless another group they're still in gives the same
//   tag. Tags given by hand (source_group_id null) are never taken off.
// - Welcome: email + app notification to someone who joins (to the
//   grown-ups in their household when they're 18 or under).
// - Request alert: the group's leaders (and its contact email) hear when
//   someone asks to join.
// Messages go out after the response (`after()`), never failing the action.

import "server-only";
import type { Prisma } from "@prisma/client";
import { after } from "next/server";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { siteOrigin } from "@/lib/site-origin";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import { addTagToPeople } from "@/modules/tags/add";
import { fireLater } from "@/modules/workflows/triggers";
import {
	requestEmail,
	requestLine,
	requestPayload,
	welcomeEmail,
	welcomePayload,
} from "./automation-rules";
import { scheduleText } from "./rules";

type Tx = Prisma.TransactionClient;

// ─── Tag on join ───────────────────────────────────────────────────────────

/** Give the group's join tag to people who just became active members. */
export async function applyJoinTag(
	tx: Tx,
	groupId: string,
	personIds: ReadonlyArray<string>,
	userId: string,
): Promise<number> {
	if (personIds.length === 0) return 0;
	const g = await tx.group.findUnique({
		where: { id: groupId },
		select: { joinTag: { select: { id: true, isActive: true } } },
	});
	const tag = g?.joinTag;
	if (!tag?.isActive) return 0;
	const fresh = await addTagToPeople(tx, tag.id, personIds, {
		sourceGroupId: groupId,
		createdByUserId: userId,
	});
	return fresh.length;
}

/**
 * Take off tags this group gave these people. If another group they're
 * still active in gives the same tag, that group keeps it on instead.
 */
export async function releaseJoinTag(
	tx: Tx,
	groupId: string,
	personIds?: ReadonlyArray<string>,
): Promise<number> {
	const rows = await tx.personTag.findMany({
		where: {
			sourceGroupId: groupId,
			...(personIds ? { personId: { in: [...personIds] } } : {}),
		},
		select: { personId: true, tagId: true },
	});
	let removed = 0;
	for (const r of rows) {
		const where = { personId_tagId: { personId: r.personId, tagId: r.tagId } };
		const other = await tx.groupMember.findFirst({
			where: {
				personId: r.personId,
				status: "active",
				groupId: { not: groupId },
				group: { deletedAt: null, joinTagId: r.tagId },
			},
			select: { groupId: true },
		});
		if (other) {
			await tx.personTag.update({
				where,
				data: { sourceGroupId: other.groupId },
			});
		} else {
			await tx.personTag.delete({ where });
			removed += 1;
		}
	}
	return removed;
}

// ─── Sending later ─────────────────────────────────────────────────────────

/**
 * Run after the response is sent. Outside a request (tests, scripts)
 * there's nothing to send through, so it's skipped; tests call the
 * send functions directly.
 */
export function later(task: (origin: string) => Promise<unknown>): void {
	// Read the site address now: headers() can't be used inside after().
	let origin: Promise<string>;
	try {
		origin = siteOrigin();
	} catch {
		return; // Not in a request.
	}
	origin.catch(() => {});
	try {
		after(async () => {
			try {
				await task(await origin);
			} catch (err) {
				console.error("[groups] automation failed", err);
			}
		});
	} catch {
		// Not in a request.
	}
}

export const nameSelect = {
	id: true,
	firstName: true,
	nickname: true,
	lastName: true,
	email: true,
	birthdate: true,
	householdId: true,
	userId: true,
} as const;

export type PersonRow = Prisma.PersonGetPayload<{ select: typeof nameSelect }>;

const nameOf = (p: Pick<PersonRow, "firstName" | "nickname" | "lastName">) =>
	`${p.nickname || p.firstName} ${p.lastName}`.trim();

/** Adults in a child's household (who hear on the child's behalf). */
export async function grownUpsOf(householdId: string | null, now: Date) {
	if (!householdId) return [];
	const rows = await db.householdMember.findMany({
		where: {
			householdId,
			role: { in: ["head", "spouse", "adult"] },
			person: { deletedAt: null },
		},
		select: { person: { select: nameSelect } },
	});
	return rows
		.map((r) => r.person)
		.filter((p) => !isProtectedMinor(p.birthdate, now));
}

export async function liveUserIds(people: PersonRow[]): Promise<string[]> {
	const ids = people.map((p) => p.userId).filter((u): u is string => !!u);
	if (!ids.length) return [];
	const users = await db.user.findMany({
		where: { id: { in: ids }, deletedAt: null },
		select: { id: true },
	});
	return users.map((u) => u.id);
}

// ─── Welcome ───────────────────────────────────────────────────────────────

/** After people become active members: send the welcome, if it's on. */
export function welcomeLater(groupId: string, personIds: string[]): void {
	if (personIds.length)
		later((origin) => sendWelcome(groupId, personIds, origin));
	// "Someone joins a group" workflow automations (docs/07 § 124).
	fireLater({ kind: "group_joined", groupId, personIds });
}

export async function sendWelcome(
	groupId: string,
	personIds: ReadonlyArray<string>,
	origin: string,
	sender?: PushSender | null,
	now = new Date(),
): Promise<{ emails: string[]; pushedUserIds: string[] }> {
	const out = { emails: [] as string[], pushedUserIds: [] as string[] };
	const g = await db.group.findFirst({
		where: { id: groupId, deletedAt: null, welcomeOn: true },
	});
	if (!g || personIds.length === 0) return out;
	const people = await db.person.findMany({
		where: { id: { in: [...personIds] }, deletedAt: null },
		select: nameSelect,
	});
	for (const p of people) {
		const child = isProtectedMinor(p.birthdate, now);
		const to = child ? await grownUpsOf(p.householdId, now) : [p];
		const w = {
			groupId,
			groupName: g.name,
			message: g.welcomeMessage,
			scheduleText: scheduleText(g),
			locationType: g.locationType,
			location: g.location,
			address: g.address,
			virtualUrl: g.virtualUrl,
			childName: child ? p.nickname || p.firstName : undefined,
			origin,
		};
		const userIds = await liveUserIds(to);
		if (sender === undefined) await sendPushToUsers(userIds, welcomePayload(w));
		else await sendPushToUsers(userIds, welcomePayload(w), sender);
		out.pushedUserIds.push(...userIds);
		const emails = [
			...new Set(to.map((t) => t.email).filter((e): e is string => !!e)),
		];
		out.emails.push(...emails);
		if (emailEnabled()) {
			const m = welcomeEmail(w);
			for (const email of emails) await sendEmail({ to: email, ...m });
		}
	}
	return out;
}

// ─── Request alert ─────────────────────────────────────────────────────────

/** After someone asks to join: tell the leaders, if it's on. */
export function requestAlertLater(
	groupId: string,
	requesterPersonId: string | null,
	personIds: string[],
): void {
	if (personIds.length) {
		later((origin) =>
			sendRequestAlert(groupId, requesterPersonId, personIds, origin),
		);
	}
}

export async function sendRequestAlert(
	groupId: string,
	requesterPersonId: string | null,
	personIds: ReadonlyArray<string>,
	origin: string,
	sender?: PushSender | null,
	now = new Date(),
): Promise<{ emails: string[]; pushedUserIds: string[]; line: string }> {
	const out = {
		emails: [] as string[],
		pushedUserIds: [] as string[],
		line: "",
	};
	const g = await db.group.findFirst({
		where: { id: groupId, deletedAt: null, notifyLeadersOfRequests: true },
		select: {
			name: true,
			contactEmail: true,
			members: {
				where: {
					role: "leader",
					status: "active",
					person: { deletedAt: null },
				},
				select: { person: { select: nameSelect } },
			},
		},
	});
	if (!g || personIds.length === 0) return out;
	const people = await db.person.findMany({
		where: { id: { in: [...personIds] }, deletedAt: null },
		select: nameSelect,
	});
	const requester = requesterPersonId
		? await db.person.findUnique({
				where: { id: requesterPersonId },
				select: nameSelect,
			})
		: null;
	const adults = people.filter((p) => !isProtectedMinor(p.birthdate, now));
	const includesSelf = !!requester && people.some((p) => p.id === requester.id);
	const otherAdults = adults.filter((p) => p.id !== requester?.id).map(nameOf);
	const base = {
		requester: requester
			? nameOf(requester)
			: (otherAdults.shift() ?? "Someone"),
		includesSelf: includesSelf || (!requester && adults.length > 0),
		otherAdults,
		childCount: people.length - adults.length,
	};
	const leaders = g.members.map((m) => m.person);
	const userIds = await liveUserIds(leaders);
	const payload = requestPayload({
		groupId,
		groupName: g.name,
		line: requestLine(base),
	});
	if (sender === undefined) await sendPushToUsers(userIds, payload);
	else await sendPushToUsers(userIds, payload, sender);
	out.pushedUserIds = userIds;
	out.emails = [
		...new Set(
			[g.contactEmail, ...leaders.map((l) => l.email)].filter(
				(e): e is string => !!e,
			),
		),
	];
	out.line = requestLine({ ...base, groupName: g.name });
	if (emailEnabled()) {
		const m = requestEmail({
			groupId,
			groupName: g.name,
			line: out.line,
			origin,
		});
		for (const email of out.emails) await sendEmail({ to: email, ...m });
	}
	return out;
}
