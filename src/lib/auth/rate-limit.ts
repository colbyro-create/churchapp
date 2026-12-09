// Our own sign-in attempt limiter (docs/07 § 3.2) — pure rules, no I/O.
// Supabase has its own limits too; ours are stricter, per email AND per
// network address, and keep a record of failures (auth_attempts table).
//
// Limits apply to whatever email was typed, whether or not it has an
// account, so the "too many attempts" message never reveals who has one.

export type AuthAttemptKind =
	| "password"
	| "email_code"
	| "email_send"
	| "password_reset";

export type AttemptRule = {
	/** Look-back window in minutes. */
	windowMinutes: number;
	/** Most attempts allowed per typed email inside the window. */
	perEmail: number;
	/** Most attempts allowed per network address inside the window. */
	perIp: number;
	/** Count only failed attempts (sign-ins) or every attempt (emails sent). */
	counts: "failures" | "all";
};

export const ATTEMPT_RULES: Record<AuthAttemptKind, AttemptRule> = {
	// 5 wrong passwords for one email → wait 15 minutes. A church office
	// shares one Wi-Fi address, so the per-address limit is generous.
	password: { windowMinutes: 15, perEmail: 5, perIp: 30, counts: "failures" },
	email_code: { windowMinutes: 15, perEmail: 5, perIp: 30, counts: "failures" },
	// Emails cost money and can be used to pester someone's inbox.
	email_send: { windowMinutes: 60, perEmail: 3, perIp: 15, counts: "all" },
	password_reset: { windowMinutes: 60, perEmail: 3, perIp: 15, counts: "all" },
};

export type AttemptCounts = {
	emailCount: number;
	ipCount: number;
	/** Oldest counted attempt in the window (for "try again in N minutes"). */
	oldestAt: Date | null;
};

export type AttemptDecision =
	| { allowed: true }
	| { allowed: false; retryAfterMinutes: number };

export function windowStart(kind: AuthAttemptKind, now: Date): Date {
	return new Date(now.getTime() - ATTEMPT_RULES[kind].windowMinutes * 60_000);
}

export function decideAttempt(
	kind: AuthAttemptKind,
	counts: AttemptCounts,
	now: Date,
): AttemptDecision {
	const rule = ATTEMPT_RULES[kind];
	if (counts.emailCount < rule.perEmail && counts.ipCount < rule.perIp) {
		return { allowed: true };
	}
	// Free again once the oldest counted attempt leaves the window.
	const freeAt = counts.oldestAt
		? counts.oldestAt.getTime() + rule.windowMinutes * 60_000
		: now.getTime() + rule.windowMinutes * 60_000;
	const minutes = Math.ceil((freeAt - now.getTime()) / 60_000);
	return {
		allowed: false,
		retryAfterMinutes: Math.min(rule.windowMinutes, Math.max(1, minutes)),
	};
}

export function tooManyMessage(minutes: number): string {
	return `Too many attempts. Please wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`;
}

/** First address in x-forwarded-for (set by Vercel), else x-real-ip. */
export function clientIpFrom(h: {
	get(name: string): string | null;
}): string | null {
	const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
	const ip = fwd || h.get("x-real-ip")?.trim();
	return ip ? ip.slice(0, 64) : null;
}
