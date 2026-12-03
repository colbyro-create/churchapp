// Decides how a Supabase Auth user maps onto a local `users` row.
//
// Pure function (no DB) so every branch is unit-tested. The rules:
//   1. A row already linked to this auth user id → use it.
//   2. Otherwise, a row with the same email that isn't linked to anyone yet
//      → link it, but ONLY if Supabase has confirmed the email. This is how
//      invited staff and imported members claim their existing record.
//      An unconfirmed email never claims a row (it could belong to someone
//      else), and a row already linked to a different auth user is never
//      re-linked.
//   3. Otherwise → create a brand-new row with role "member". Nobody can
//      sign themselves up into a leader role; admins grant roles in the app.

export type LinkCandidate = {
	id: string;
	authUserId: string | null;
	deletedAt: Date | null;
};

export type AuthLinkDecision =
	| { kind: "existing"; userId: string }
	| { kind: "link"; userId: string }
	| { kind: "create" }
	| { kind: "reject"; reason: "deleted" | "email-unconfirmed" | "email-taken" };

export function decideAuthLink(input: {
	authUserId: string;
	emailConfirmed: boolean;
	byAuthId: LinkCandidate | null;
	byEmail: LinkCandidate | null;
}): AuthLinkDecision {
	const { authUserId, emailConfirmed, byAuthId, byEmail } = input;

	if (byAuthId) {
		if (byAuthId.deletedAt) return { kind: "reject", reason: "deleted" };
		return { kind: "existing", userId: byAuthId.id };
	}

	if (byEmail) {
		if (byEmail.deletedAt) return { kind: "reject", reason: "deleted" };
		if (byEmail.authUserId && byEmail.authUserId !== authUserId) {
			return { kind: "reject", reason: "email-taken" };
		}
		if (!emailConfirmed) return { kind: "reject", reason: "email-unconfirmed" };
		return { kind: "link", userId: byEmail.id };
	}

	if (!emailConfirmed) return { kind: "reject", reason: "email-unconfirmed" };
	return { kind: "create" };
}
