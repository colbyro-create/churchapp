// Reads for a profile's Permissions page (docs/07 § 137). Admin only
// (`user.role_change`, like Users & roles).

import "server-only";
import type { AppModule, GrantLevel } from "@prisma/client";
import type { AppUser } from "@/lib/auth/get-current-user";
import { pickPendingInvite } from "@/lib/auth/invites";
import { requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { readInviteGrants } from "./access-rules";

export type PersonAccess = {
	personId: string;
	name: string;
	email: string | null;
	/** 18 and under, or a child in a household: never gets permissions. */
	isChild: boolean;
	/** The account tied to this profile. */
	account: {
		userId: string;
		role: string;
		grants: Partial<Record<AppModule, GrantLevel>>;
		isYou: boolean;
	} | null;
	/** Set before they have an account: applied at first sign-in. */
	pending: {
		role: string;
		grants: Partial<Record<AppModule, GrantLevel>>;
		expiresAt: Date;
	} | null;
	/** An account uses this email but isn't tied to this profile. */
	emailTaken: boolean;
};

export async function getPersonAccess(
	user: AppUser,
	personId: string,
	now: Date = new Date(),
): Promise<PersonAccess | null> {
	requirePermission(user, "user.role_change");
	const p = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: {
			id: true,
			firstName: true,
			nickname: true,
			lastName: true,
			email: true,
			birthdate: true,
			userId: true,
			householdMemberships: { select: { role: true } },
		},
	});
	if (!p) return null;
	const isChild =
		(p.birthdate !== null && p.birthdate > minorBirthdateCutoff(now)) ||
		p.householdMemberships.some((m) => m.role === "child");
	const acct = p.userId
		? await db.user.findFirst({
				where: { id: p.userId, deletedAt: null },
				select: {
					id: true,
					role: true,
					moduleGrants: { select: { module: true, level: true } },
				},
			})
		: null;
	const email = p.email?.trim().toLowerCase() || null;
	let pending: PersonAccess["pending"] = null;
	let emailTaken = false;
	if (!acct && email) {
		const [invites, other] = await Promise.all([
			db.invite.findMany({ where: { email } }),
			db.user.findFirst({
				where: { email: { equals: email, mode: "insensitive" } },
				select: { id: true },
			}),
		]);
		emailTaken = other !== null;
		const inv = pickPendingInvite(invites, now);
		if (inv) {
			pending = {
				role: inv.role,
				grants: readInviteGrants(inv.grants),
				expiresAt: inv.expiresAt,
			};
		}
	}
	return {
		personId: p.id,
		name: `${p.nickname || p.firstName} ${p.lastName}`.trim(),
		email,
		isChild,
		account: acct
			? {
					userId: acct.id,
					role: acct.role,
					grants: Object.fromEntries(
						acct.moduleGrants.map((g) => [g.module, g.level]),
					),
					isYou: acct.id === user.id,
				}
			: null,
		pending,
		emailTaken,
	};
}
