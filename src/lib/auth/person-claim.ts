// Linking a signed-in account to its Person record (docs/07 § 21).
//
// After a Planning Center import, most people already have a Person row with
// their email on it. When they sign in with that (confirmed) email, we link
// their account to it so "My profile" and "My household" just work.
//
// Rules (pure — tested in person-claim.test.ts):
// - Only Person rows with that email, not deleted, and not linked to another
//   account are candidates.
// - Children never get claimed: 18 and under, or listed as a child in a
//   household. (Families often share one email; the grown-up should get the
//   adult's record, never the child's.)
// - Exactly one adult candidate → link it.
// - No candidates → create a Person, but only when we know the person's name.
// - Several adult candidates (e.g. a couple sharing one email) → leave the
//   account unlinked; staff link it by hand. Guessing could show someone
//   another person's profile.

import { minorBirthdateCutoff } from "@/lib/date/minors";

export type ClaimCandidate = {
	id: string;
	birthdate: Date | null;
	householdRoles: string[];
};

export type ClaimDecision =
	| { kind: "link"; personId: string }
	| { kind: "create" }
	| { kind: "none"; reason: "no_name" | "ambiguous" | "only_children" };

export function decidePersonClaim(input: {
	candidates: ClaimCandidate[];
	hasName: boolean;
	today: Date;
}): ClaimDecision {
	const cutoff = minorBirthdateCutoff(input.today);
	const adults = input.candidates.filter(
		(c) =>
			!(c.birthdate && c.birthdate > cutoff) &&
			!c.householdRoles.includes("child"),
	);
	if (adults.length === 1) return { kind: "link", personId: adults[0].id };
	if (adults.length > 1) return { kind: "none", reason: "ambiguous" };
	if (input.candidates.length > 0)
		return { kind: "none", reason: "only_children" };
	return input.hasName
		? { kind: "create" }
		: { kind: "none", reason: "no_name" };
}
