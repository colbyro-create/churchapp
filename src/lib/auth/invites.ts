// Pure helpers for invite-only accounts (docs/07 § 3.2). No DB.

export type InviteCandidate = {
	id: string;
	role: string;
	createdAt: Date;
	expiresAt: Date;
	acceptedAt: Date | null;
	revokedAt: Date | null;
};

/** How long an invite stays usable. */
export const INVITE_TTL_DAYS = 14;

export function inviteExpiry(now: Date): Date {
	return new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export function isInvitePending(invite: InviteCandidate, now: Date): boolean {
	return (
		invite.acceptedAt === null &&
		invite.revokedAt === null &&
		invite.expiresAt.getTime() > now.getTime()
	);
}

/** The newest still-usable invite, or null. */
export function pickPendingInvite<T extends InviteCandidate>(
	invites: readonly T[],
	now: Date,
): T | null {
	return (
		[...invites]
			.filter((i) => isInvitePending(i, now))
			.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
	);
}
