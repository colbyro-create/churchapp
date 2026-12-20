// "Send a message" from the News tab (docs/07 § 115). Pure rules — no
// database — so they're easy to test.
//
// - Who: everyone, a saved list, a group, a serve team, or the people
//   signed up for a registration. Children (18 and under) never get one;
//   for a group or registration their household grown-ups do instead.
// - How: app notification, email, or both. Email skips people who turned
//   church emails off, and people sharing an address get one email.
// - When: now, or at a time you pick (up to 60 days ahead).

import { isProtectedMinor } from "@/modules/dashboard/dates";

export const TITLE_MAX = 80;
export const BODY_MAX = 1000;
/** Messages one person may send in an hour (not counting scheduled ones). */
export const MESSAGES_PER_HOUR = 3;
/** Largest number of emails one message sends. */
export const MAX_EMAILS = 2000;
export const MAX_DAYS_AHEAD = 60;

export const AUDIENCES = [
	"everyone",
	"list",
	"group",
	"team",
	"registration",
] as const;
export type Audience = (typeof AUDIENCES)[number];

export const AUDIENCE_LABEL: Record<Audience, string> = {
	everyone: "Everyone",
	list: "A saved list",
	group: "A group",
	team: "A serve team",
	registration: "People signed up for something",
};

export const ATTACH_KINDS = [
	"none",
	"page",
	"event",
	"registration",
	"sermon",
] as const;
export type AttachKind = (typeof ATTACH_KINDS)[number];

export const ATTACH_LABEL: Record<AttachKind, string> = {
	none: "Nothing",
	page: "A News page",
	event: "An event",
	registration: "A sign-up",
	sermon: "A sermon",
};

/** Where the attached thing opens in the members app. */
export function attachHref(
	kind: AttachKind,
	id: string | null,
	slug?: string | null,
): string | null {
	if (!id || kind === "none") return null;
	const safe = encodeURIComponent(id);
	switch (kind) {
		case "page":
			return `/my/news/${encodeURIComponent(slug || id)}`;
		case "event":
			return `/my/events/${safe}`;
		case "registration":
			return `/my/signups/${safe}`;
		case "sermon":
			return `/my/media/${safe}`;
	}
}

export const ATTACH_BUTTON: Record<AttachKind, string> = {
	none: "",
	page: "Read more",
	event: "See the event",
	registration: "Sign up",
	sermon: "Watch",
};

/** A send time is fine: not in the past (5 minutes' grace), ≤ 60 days out. */
export function sendTimeProblem(sendAt: Date, now: Date): string | null {
	if (Number.isNaN(sendAt.getTime())) return "Pick a date and time.";
	if (sendAt.getTime() < now.getTime() - 5 * 60_000) {
		return "That time has already passed.";
	}
	if (sendAt.getTime() > now.getTime() + MAX_DAYS_AHEAD * 86_400_000) {
		return `Messages can be scheduled up to ${MAX_DAYS_AHEAD} days ahead.`;
	}
	return null;
}

export type MessageStatus = "scheduled" | "sending" | "sent" | "canceled";

export function messageStatus(m: {
	sentAt: Date | null;
	finishedAt: Date | null;
	canceledAt: Date | null;
}): MessageStatus {
	if (m.canceledAt) return "canceled";
	if (!m.sentAt) return "scheduled";
	return m.finishedAt ? "sent" : "sending";
}

export const STATUS_LABEL: Record<MessageStatus, string> = {
	scheduled: "Scheduled",
	sending: "Sending",
	sent: "Sent",
	canceled: "Canceled",
};

/** Whole-number percent, 0 when there's nobody. */
export function percent(part: number, whole: number): number {
	return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export type Candidate = {
	personId: string;
	userId: string | null;
	email: string | null;
	birthdate: Date | null;
	emailOptOutAt: Date | null;
};

export type PlannedRecipient = {
	personId: string;
	userId: string | null;
	/** Set only on the first person at each address (one email each). */
	email: string | null;
};

/**
 * Who gets the message. Children are left out (counted); people are only
 * listed once; only the first person at an email address gets the email,
 * and only if they haven't turned church emails off.
 */
export function planMessageRecipients(
	people: ReadonlyArray<Candidate>,
	today: Date,
	byEmail: boolean,
): {
	recipients: PlannedRecipient[];
	skippedChildren: number;
	withApp: number;
	withEmail: number;
} {
	const seen = new Set<string>();
	const addresses = new Set<string>();
	const recipients: PlannedRecipient[] = [];
	let skippedChildren = 0;
	for (const p of people) {
		if (seen.has(p.personId)) continue;
		seen.add(p.personId);
		if (isProtectedMinor(p.birthdate, today)) {
			skippedChildren++;
			continue;
		}
		const e = p.email?.trim().toLowerCase() || null;
		let email: string | null = null;
		if (byEmail && e?.includes("@") && !p.emailOptOutAt && !addresses.has(e)) {
			addresses.add(e);
			email = e;
		}
		recipients.push({ personId: p.personId, userId: p.userId, email });
	}
	return {
		recipients,
		skippedChildren,
		withApp: recipients.filter((r) => r.userId).length,
		withEmail: recipients.filter((r) => r.email).length,
	};
}

/** The plain-text email: message, button link, then the "stop" line. */
export function messageEmailText(input: {
	body: string;
	link: string;
	button: string;
	stopLink: string | null;
}): string {
	return [
		input.body,
		"",
		`${input.button}: ${input.link}`,
		"",
		"—",
		"Heart City Church · Angleton, TX",
		input.stopLink
			? `Don't want emails like this? ${input.stopLink}`
			: "— Heart City Church",
	].join("\n");
}
