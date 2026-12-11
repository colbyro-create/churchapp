// Pure rules for guest sign-ups (docs/07 § 55).

/** New guest records one email may create per day. */
export const GUEST_DAILY_LIMIT_PER_EMAIL = 3;
/** New guest records church-wide per hour (stops a flood of fake people). */
export const GUEST_HOURLY_LIMIT = 30;

export const GUEST_LIMIT_MESSAGE =
	"We've had a lot of sign-ups from this form just now. Please try again later, or sign in.";

/** Name comparison that ignores case, spaces and accents. */
export function sameName(a: string, b: string): boolean {
	const norm = (s: string) =>
		s
			.normalize("NFD")
			.replace(/\p{Diacritic}/gu, "")
			.toLowerCase()
			.replace(/\s+/g, " ")
			.trim();
	return norm(a) === norm(b);
}

/**
 * Whether a guest may reuse an existing record instead of making a new one.
 * Only a record a guest made before (no account linked, same email, same
 * first and last name): never a member's or an imported record, so nobody
 * can sign up "as" someone else by typing their email.
 */
export function canReuseGuestRecord(
	rec: {
		createdVia: string | null;
		userId: string | null;
		email: string | null;
		firstName: string;
		lastName: string;
	},
	g: { email: string; firstName: string; lastName: string },
): boolean {
	return (
		rec.createdVia === "guest" &&
		rec.userId === null &&
		(rec.email ?? "").toLowerCase() === g.email.toLowerCase() &&
		sameName(rec.firstName, g.firstName) &&
		sameName(rec.lastName, g.lastName)
	);
}

export function overGuestLimit(byEmailToday: number, lastHour: number) {
	return (
		byEmailToday >= GUEST_DAILY_LIMIT_PER_EMAIL ||
		lastHour >= GUEST_HOURLY_LIMIT
	);
}
