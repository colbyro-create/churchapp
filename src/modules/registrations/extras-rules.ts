// Registrations part 3 (docs/07 § 58), pure rules: reminder timing, staff
// alert emails, waivers, assignments and the roster download. Unit-tested.

import { addDays } from "@/modules/groups/events-rules";

// ─── Reminders ─────────────────────────────────────────────────────────────

/**
 * A reminder goes out once, on or after its day (N days before the event,
 * church time) and never on or after the event's start.
 */
export function registrationReminderDue(
	r: { daysBefore: number; sentAt: Date | null },
	e: { startKey: string; startsAt: Date },
	todayKey: string,
	now: Date,
): boolean {
	if (r.sentAt) return false;
	if (now >= e.startsAt) return false;
	return todayKey >= addDays(e.startKey, -r.daysBefore);
}

export function reminderLabel(daysBefore: number): string {
	if (daysBefore === 0) return "The morning of the event";
	if (daysBefore === 1) return "1 day before";
	return `${daysBefore} days before`;
}

// ─── Staff alerts ──────────────────────────────────────────────────────────

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const MAX_ALERT_EMAILS = 5;

/** "a@x.org, b@y.org" → cleaned list, or an error message. */
export function parseAlertEmails(
	text: string,
): { ok: true; emails: string[] } | { ok: false; error: string } {
	const parts = text
		.split(/[\s,;]+/)
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);
	const emails = [...new Set(parts)];
	const bad = emails.find((e) => !EMAIL.test(e) || e.length > 200);
	if (bad) return { ok: false, error: `"${bad}" isn't an email address.` };
	if (emails.length > MAX_ALERT_EMAILS) {
		return {
			ok: false,
			error: `Up to ${MAX_ALERT_EMAILS} email addresses.`,
		};
	}
	return { ok: true, emails };
}

/**
 * The alert staff get for a new registration. Children are counted, never
 * named; a contact who is a child is "a family".
 */
export function staffAlertEmail(a: {
	eventName: string;
	number: number;
	contactName: string | null;
	adults: number;
	children: number;
	waitlisted: number;
	link: string;
}): { subject: string; text: string } {
	const who = a.contactName ?? "A family";
	const total = a.adults + a.children;
	const parts = [`${total} ${total === 1 ? "person" : "people"}`];
	if (a.children) {
		parts.push(`${a.children} ${a.children === 1 ? "child" : "children"}`);
	}
	if (a.waitlisted) parts.push(`${a.waitlisted} on the waitlist`);
	return {
		subject: `New registration #${a.number}: ${a.eventName}`,
		text: `${who} registered for ${a.eventName} — ${parts.join(", ")}.\n\nSee it: ${a.link}\n\n— Heart City Church`,
	};
}

// ─── Waivers ───────────────────────────────────────────────────────────────

export type AgreementInput = { signedName: string; agreed: string[] };

/** Every active form ticked and a name typed, or the first problem. */
export function checkAgreements(
	forms: ReadonlyArray<{ id: string; title: string }>,
	input: AgreementInput | undefined,
): { ok: true } | { ok: false; error: string; path: string } {
	if (!forms.length) return { ok: true };
	const agreed = new Set(input?.agreed ?? []);
	const missing = forms.find((f) => !agreed.has(f.id));
	if (missing) {
		return {
			ok: false,
			error: `Please read and agree to "${missing.title}".`,
			path: `agree:${missing.id}`,
		};
	}
	const name = (input?.signedName ?? "").trim();
	if (name.length < 2) {
		return {
			ok: false,
			error: "Type your full name to sign.",
			path: "signedName",
		};
	}
	return { ok: true };
}

// ─── Assignments ───────────────────────────────────────────────────────────

/** Spots left in one place (null = no limit). */
export function spotsLeft(capacity: number | null, taken: number) {
	return capacity === null ? null : Math.max(0, capacity - taken);
}

// ─── Email everyone ────────────────────────────────────────────────────────

/** At most this many "email everyone" sends per registration per hour. */
export const MESSAGES_PER_HOUR = 3;

export const AUDIENCE_LABEL = {
	confirmed: "Everyone confirmed",
	waitlisted: "Everyone on the waitlist",
	everyone: "Confirmed and waitlist",
} as const;

/** One email per contact address, lower-cased, blanks dropped. */
export function uniqueEmails(list: ReadonlyArray<string | null | undefined>) {
	return [
		...new Set(
			list.map((e) => (e ?? "").trim().toLowerCase()).filter((e) => e),
		),
	];
}
