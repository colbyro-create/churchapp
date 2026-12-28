// Delete my account (docs/07 § 140) — pure rules, no DB.
//
// Apple's App Store rule 5.1.1(v): an app with sign-in must let people
// delete their account from inside the app. What "delete" means here:
//   • the sign-in itself is removed (Supabase Auth user), so they can't sign in;
//   • the `users` row stays (other rows point at it — events they made,
//     messages they posted) but is wiped: name → "Former member", email →
//     a blank placeholder, role → member, no grants;
//   • things that are only theirs go: app notifications on their phones,
//     chat mutes, sermon progress, visit counts, private prayer requests,
//     Claude email drafts, family-search history;
//   • their church record (Person) is unlinked and kept for the church
//     office — unless they tick "also remove my church profile".
// Admins and staff can't delete themselves here (`account.delete` is false
// for them): another admin changes their role first, so the church never
// loses its last admin by accident.

/** The word they type to confirm. */
export const CONFIRM_WORD = "DELETE";

/** True when the typed word matches (any case, spaces trimmed). */
export function confirmWordOk(typed: string | null | undefined): boolean {
	return (typed ?? "").trim().toUpperCase() === CONFIRM_WORD;
}

/** Name left on the wiped `users` row (shown where their old posts are). */
export const FORMER_NAME = { firstName: "Former", lastName: "member" } as const;

/**
 * The placeholder email for a wiped row. `users.email` is unique and
 * required, so it gets a per-row address on a domain that can't exist
 * (`.invalid` is reserved). Frees their real address to sign up again later.
 */
export function deletedEmail(userId: string): string {
	return `deleted-${userId}@deleted.invalid`;
}

/** True for a placeholder address made by deletedEmail(). */
export function isDeletedEmail(email: string): boolean {
	return /^deleted-[^@]+@deleted\.invalid$/.test(email);
}
