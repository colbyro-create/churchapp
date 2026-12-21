// Add spouse by name (docs/07 § 120).
//
//   • "Does your spouse have an account?" Yes → type their name. Results
//     come only from people who already have an account in the app, are
//     grown-ups, and aren't in your household. Each shows first name + last
//     initial — no email, phone, address, picture or age.
//   • Needs 3+ letters of a first name; 30 searches an hour per account.
//   • Tapping Add sends them a request. Nobody is moved into a household
//     until that person taps Accept on their own Family page (otherwise
//     anyone could pull a stranger in and see their details).
//   • No → the invite link / QR (docs/07 § 119) stays as it is.

import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { sendPushToUsers } from "@/modules/notifications/send";
import {
	FAMILY_SEARCH_RESULTS,
	FAMILY_SEARCHES_PER_HOUR,
	INVITE_DAYS,
	inviteState,
	MAX_OPEN_INVITES,
	newFamilyCode,
	parseNameSearch,
	privateNameLabel,
} from "./family-rules";
import {
	_ensureMyHousehold,
	_joinFamily,
	type JoinResult,
} from "./family-self";
import { ADULT_HOUSEHOLD_ROLES } from "./schema";

const DAY = 86_400_000;
const HOUR = 3_600_000;

export type FoundAdult = { personId: string; label: string; pending: boolean };
export type FindResult =
	| { status: "short" }
	| { status: "limited" }
	| { status: "ok"; results: FoundAdult[] };

async function myAdultSelf(user: AppUser, now: Date) {
	const me = await db.person.findFirst({
		where: { id: user.personId ?? "", deletedAt: null },
		select: { id: true, birthdate: true, householdId: true },
	});
	if (!me) throw new NotFoundError("Person", user.personId ?? "");
	if (me.birthdate && me.birthdate > minorBirthdateCutoff(now))
		throw new ValidationError(
			"This is for grown-ups. Children are added by a parent.",
		);
	return me;
}

/** Grown-ups with an account, found by first name (+ optional last name). */
export async function _findAdultsWithAccounts(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<FindResult> {
	const { q } = z.object({ q: z.string().max(100) }).parse(input);
	requirePermission(user, "household.find");
	const me = await myAdultSelf(user, now);
	const search = parseNameSearch(q);
	if (!search.ok) return { status: "short" };

	const recent = await db.familySearch.count({
		where: {
			userId: user.id,
			createdAt: { gt: new Date(now.getTime() - HOUR) },
		},
	});
	if (recent >= FAMILY_SEARCHES_PER_HOUR) return { status: "limited" };
	await db.familySearch.create({ data: { userId: user.id } });

	const firstMatch = [
		{ firstName: { startsWith: search.first, mode: "insensitive" as const } },
		{ nickname: { startsWith: search.first, mode: "insensitive" as const } },
	];
	const rows = await db.person.findMany({
		where: {
			deletedAt: null,
			id: { not: me.id },
			// Only people who have signed up for the app.
			userId: { not: null },
			user: { deletedAt: null },
			// Grown-ups only (no birthday on file counts as grown-up).
			OR: [
				{ birthdate: null },
				{ birthdate: { lte: minorBirthdateCutoff(now) } },
			],
			AND: [
				{ OR: firstMatch },
				...(search.last
					? [
							{
								lastName: {
									startsWith: search.last,
									mode: "insensitive" as const,
								},
							},
						]
					: []),
				...(me.householdId
					? [
							// (SQL NOT on a null household would drop people with none.)
							{
								OR: [
									{ householdId: null },
									{ householdId: { not: me.householdId } },
								],
							},
						]
					: []),
			],
		},
		orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
		take: FAMILY_SEARCH_RESULTS,
		select: { id: true, firstName: true, nickname: true, lastName: true },
	});
	const pendingFor = me.householdId
		? new Set(
				(
					await db.householdInvite.findMany({
						where: {
							householdId: me.householdId,
							invitedPersonId: { in: rows.map((r) => r.id) },
							acceptedAt: null,
							revokedAt: null,
							expiresAt: { gt: now },
						},
						select: { invitedPersonId: true },
					})
				).map((r) => r.invitedPersonId),
			)
		: new Set<string | null>();
	return {
		status: "ok",
		results: rows.map((r) => ({
			personId: r.id,
			label: privateNameLabel(r),
			pending: pendingFor.has(r.id),
		})),
	};
}

const sendSchema = z.object({
	personId: z.string().min(1),
	role: z.enum(["spouse", "adult"]),
});

/** Ask a grown-up with an account to join your household. */
export async function _sendFamilyRequest(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ id: string; label: string }> {
	const { personId, role } = sendSchema.parse(input);
	requirePermission(user, "household.find");
	await myAdultSelf(user, now);
	const householdId = await _ensureMyHousehold(user);
	// Only a grown-up of the household may ask someone in.
	const mine = await db.householdMember.findFirst({
		where: {
			householdId,
			personId: user.personId ?? "",
			role: { in: [...ADULT_HOUSEHOLD_ROLES] },
		},
	});
	if (!mine) throw new NotFoundError("Household", householdId);

	const target = await db.person.findFirst({
		where: {
			id: personId,
			deletedAt: null,
			userId: { not: null },
			user: { deletedAt: null },
		},
		select: {
			id: true,
			userId: true,
			firstName: true,
			nickname: true,
			lastName: true,
			birthdate: true,
			householdId: true,
		},
	});
	// Same answer for "no such person", a child, or no account.
	if (
		!target ||
		target.id === user.personId ||
		(target.birthdate && target.birthdate > minorBirthdateCutoff(now))
	)
		throw new NotFoundError("Person", personId);
	if (target.householdId === householdId)
		throw new ConflictError("They're already in your family.");

	const open = await db.householdInvite.findMany({
		where: {
			householdId,
			acceptedAt: null,
			revokedAt: null,
			expiresAt: { gt: now },
		},
		select: { invitedPersonId: true },
	});
	if (open.some((o) => o.invitedPersonId === target.id))
		throw new ConflictError(
			"You've already asked them. They just need to accept.",
		);
	if (open.length >= MAX_OPEN_INVITES)
		throw new ConflictError(
			"You have lots of open invites. Cancel one before making another.",
		);

	const row = await db.householdInvite.create({
		data: {
			householdId,
			role,
			invitedPersonId: target.id,
			code: newFamilyCode((n) => randomBytes(n)),
			createdByUserId: user.id,
			expiresAt: new Date(now.getTime() + INVITE_DAYS * DAY),
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "household.request_sent",
		entityType: "Household",
		entityId: householdId,
		metadata: { inviteId: row.id, role, personId: target.id },
	});
	const from =
		[user.firstName, user.lastName].filter(Boolean).join(" ") || "Someone";
	if (target.userId)
		await sendPushToUsers([target.userId], {
			title: "Family request",
			body: `${from} wants to add you to their family. Tap to answer.`,
			url: "/my/family",
		}).catch(() => undefined);
	return { id: row.id, label: privateNameLabel(target) };
}

export type FamilyRequestForMe = {
	id: string;
	householdName: string;
	from: string;
	role: "spouse" | "adult";
};

/** Requests waiting for me to accept (shown on my Family page + bell). */
export async function listFamilyRequestsForMe(
	user: AppUser,
	now = new Date(),
): Promise<FamilyRequestForMe[]> {
	if (!user.personId) return [];
	const rows = await db.householdInvite.findMany({
		where: {
			invitedPersonId: user.personId,
			acceptedAt: null,
			revokedAt: null,
			expiresAt: { gt: now },
			household: { deletedAt: null },
		},
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			role: true,
			createdByUserId: true,
			acceptedAt: true,
			revokedAt: true,
			expiresAt: true,
			household: { select: { name: true } },
		},
	});
	const open = rows.filter((r) => inviteState(r, now) === "open");
	const users = await db.user.findMany({
		where: { id: { in: open.map((r) => r.createdByUserId) } },
		select: { id: true, firstName: true, lastName: true },
	});
	const name = new Map(
		users.map((u) => [
			u.id,
			[u.firstName, u.lastName].filter(Boolean).join(" ") || "Someone",
		]),
	);
	return open.map((r) => ({
		id: r.id,
		householdName: r.household.name,
		from: name.get(r.createdByUserId) ?? "Someone",
		role: r.role === "spouse" ? "spouse" : "adult",
	}));
}

export async function countFamilyRequestsForMe(user: AppUser): Promise<number> {
	if (!user.personId) return 0;
	return db.householdInvite.count({
		where: {
			invitedPersonId: user.personId,
			acceptedAt: null,
			revokedAt: null,
			expiresAt: { gt: new Date() },
			household: { deletedAt: null },
		},
	});
}

/** Accept or turn down a request sent to me. */
export async function _answerFamilyRequest(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<JoinResult | { status: "declined" }> {
	const { inviteId, accept } = z
		.object({ inviteId: z.string().min(1), accept: z.boolean() })
		.parse(input);
	requirePermission(user, "household.join");
	const inv = await db.householdInvite.findFirst({
		where: { id: inviteId, invitedPersonId: user.personId ?? "" },
		select: { id: true, code: true, householdId: true, acceptedAt: true },
	});
	if (!inv) throw new NotFoundError("Invite", inviteId);
	if (!accept) {
		if (!inv.acceptedAt)
			await db.householdInvite.update({
				where: { id: inv.id },
				data: { revokedAt: now },
			});
		await audit({
			actorUserId: user.id,
			action: "household.request_declined",
			entityType: "Household",
			entityId: inv.householdId,
			metadata: { inviteId: inv.id },
		});
		return { status: "declined" };
	}
	return _joinFamily(user, { code: inv.code }, now);
}
