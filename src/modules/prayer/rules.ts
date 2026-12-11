// Prayer requests: pure rules (docs/07 § 49). No database here.
//
// Privacy: the email and app alert to staff never include the request
// itself, only who sent it and whether they'd like someone to reach out.
// Staff read the words in the app, where opening the list is audited.

import type { PushPayload } from "@/modules/notifications/payload";

export const PRAYER_MAX_LENGTH = 2000;
/** Requests one person may send in an hour (stops accidental repeats). */
export const PRAYER_HOURLY_LIMIT = 5;
export const PRAYER_INBOX_PATH = "/prayer";

/** "Mike T." — or "Someone" when we don't have a name. */
export function senderLabel(first: string, last: string): string {
	const f = first.trim();
	const l = last.trim();
	if (!f) return "Someone";
	return l ? `${f} ${l[0]?.toUpperCase()}.` : f;
}

export function tooManyRecent(countLastHour: number): boolean {
	return countLastHour >= PRAYER_HOURLY_LIMIT;
}

export type PrayerAlert = { from: string; wantsContact: boolean };

export function prayerAlertEmail(
	a: PrayerAlert,
	origin: string,
): { subject: string; text: string } {
	const ask = a.wantsContact ? " and would like someone to reach out" : "";
	return {
		subject: a.wantsContact
			? `Prayer request (wants a call): ${a.from}`
			: `Prayer request: ${a.from}`,
		text: [
			`${a.from} sent a prayer request${ask}.`,
			"",
			"For privacy, the request isn't in this email. Read it in the app:",
			`${origin}${PRAYER_INBOX_PATH}`,
		].join("\n"),
	};
}

export function prayerAlertPayload(a: PrayerAlert): PushPayload {
	return {
		title: "New prayer request",
		body: a.wantsContact
			? `${a.from} would like someone to reach out.`
			: `${a.from} sent a request.`,
		url: PRAYER_INBOX_PATH,
		tag: "prayer",
	};
}

/** Name shown to staff: church record first, then account, then email. */
export function displayName(r: {
	person: { firstName: string; lastName: string } | null;
	user: { firstName: string; lastName: string; email: string };
}): string {
	const fromPerson = r.person
		? `${r.person.firstName} ${r.person.lastName}`.trim()
		: "";
	const fromUser = `${r.user.firstName} ${r.user.lastName}`.trim();
	return fromPerson || fromUser || r.user.email || "Someone";
}
