// Creates the local `users` row the first time a confirmed Supabase Auth user
// signs in and no existing row matches (auth-link decision "create").
//
// Invite-only leader roles (docs/07 § 3.2): a pending invite for the email
// decides the role and is marked accepted. Without one, the person starts as
// a member — nobody can sign themselves up into a leader role.

import "server-only";
import type { Prisma } from "@prisma/client";
import { audit } from "@/lib/audit/log";
import { claimPersonForUser } from "@/lib/auth/claim-person";
import { UnauthorizedError } from "@/lib/auth/errors";
import { pickPendingInvite } from "@/lib/auth/invites";
import { db } from "@/lib/db";
import { readInviteGrants } from "@/modules/identity/access-rules";

export async function provisionUserFromAuth<S extends Prisma.UserSelect>(
	input: {
		authUserId: string;
		/** Confirmed, lowercased email. */
		email: string;
		firstName: string;
		lastName: string;
	},
	select: S,
	now: Date = new Date(),
): Promise<Prisma.UserGetPayload<{ select: S }>> {
	return db.$transaction(async (tx) => {
		const invite = pickPendingInvite(
			await tx.invite.findMany({ where: { email: input.email } }),
			now,
		);
		const created = await tx.user.create({
			data: {
				authUserId: input.authUserId,
				email: input.email,
				firstName: input.firstName,
				lastName: input.lastName,
				role: invite?.role ?? "member",
			},
			select: { id: true },
		});
		if (invite) {
			// Guard against a double-accept race.
			const { count } = await tx.invite.updateMany({
				where: { id: invite.id, acceptedAt: null, revokedAt: null },
				data: { acceptedAt: now, acceptedByUserId: created.id },
			});
			if (count !== 1) throw new UnauthorizedError();
			// Area levels set on their profile before they had an account
			// (docs/07 § 137).
			const levels = readInviteGrants(invite.grants);
			for (const [module, level] of Object.entries(levels)) {
				await tx.moduleGrant.create({
					data: {
						userId: created.id,
						module: module as keyof typeof levels,
						level,
					},
				});
			}
		}
		await audit(
			{
				actorUserId: created.id,
				action: invite ? "user.invite_accepted" : "user.self_signup",
				entityType: "User",
				entityId: created.id,
				metadata: invite
					? { inviteId: invite.id, role: invite.role }
					: undefined,
			},
			tx,
		);
		// Link their imported Person record (or create one) — docs/07 § 21.
		await claimPersonForUser(tx, created.id, now);
		return tx.user.findUniqueOrThrow({
			where: { id: created.id },
			select,
		}) as Promise<Prisma.UserGetPayload<{ select: S }>>;
	});
}
