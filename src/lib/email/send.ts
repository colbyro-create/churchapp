// Outgoing email (docs/07: church email via Resend, from info@).
// Off until RESEND_API_KEY is set in Vercel — then messages send through
// Resend's HTTP API. Never throws: a failed email must not undo a sign-up.

import "server-only";

export type Email = {
	to: string;
	subject: string;
	/** Plain text; we send simple, readable messages. */
	text: string;
};

export const EMAIL_FROM =
	process.env.EMAIL_FROM?.trim() ||
	"Heart City Church <info@heartcitychurch.net>";

export function emailEnabled(): boolean {
	return Boolean(process.env.RESEND_API_KEY?.trim());
}

/** Send one email. Returns false (and logs) when off or on failure. */
export async function sendEmail(m: Email): Promise<boolean> {
	const key = process.env.RESEND_API_KEY?.trim();
	if (!key) return false;
	try {
		const res = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${key}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from: EMAIL_FROM,
				to: [m.to],
				subject: m.subject,
				text: m.text,
			}),
		});
		if (!res.ok) {
			console.error("email: send failed", res.status);
			return false;
		}
		return true;
	} catch (err) {
		console.error(
			"email: send failed",
			err instanceof Error ? err.message : err,
		);
		return false;
	}
}

/**
 * Send up to 100 emails in one call (Resend's batch API). All or nothing:
 * returns true when Resend accepted the batch. Never throws.
 */
export async function sendEmailBatch(list: Email[]): Promise<boolean> {
	const key = process.env.RESEND_API_KEY?.trim();
	if (!key || list.length === 0) return false;
	if (list.length > 100) throw new Error("sendEmailBatch: at most 100");
	try {
		const res = await fetch("https://api.resend.com/emails/batch", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${key}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(
				list.map((m) => ({
					from: EMAIL_FROM,
					to: [m.to],
					subject: m.subject,
					text: m.text,
				})),
			),
		});
		if (!res.ok) {
			console.error("email: batch failed", res.status);
			return false;
		}
		return true;
	} catch (err) {
		console.error(
			"email: batch failed",
			err instanceof Error ? err.message : err,
		);
		return false;
	}
}
