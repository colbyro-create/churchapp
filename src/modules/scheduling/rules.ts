// Pure rules for volunteer scheduling (docs/07 § 47): blockouts, warnings
// shown while scheduling, who a volunteer sees on their team that day,
// reminder timing, and the text of emails and app notifications.
// Dates are church-calendar "YYYY-MM-DD" keys; no I/O.

import { isProtectedMinor } from "@/modules/dashboard/dates";
import { addDays } from "@/modules/groups/events-rules";
import type { PushPayload } from "@/modules/notifications/payload";
import { clip } from "@/modules/notifications/payload";

export const SERVING_PATH = "/my/serving";
const SIGN_OFF = "\n\n— Heart City Church";
/** How far back "served N times lately" looks. */
export const RECENT_DAYS = 28;
/** Serving this many times in RECENT_DAYS gets a warning. */
export const BUSY_COUNT = 3;
/** Longest single blockout. */
export const MAX_BLOCKOUT_DAYS = 366;

export type DayRange = { startsOn: string; endsOn: string };

/** A blockout covers a day when the day is between its first and last day. */
export function blockedOn(ranges: ReadonlyArray<DayRange>, dayKey: string) {
	return ranges.some((r) => r.startsOn <= dayKey && dayKey <= r.endsOn);
}

/** Checks a new blockout: an error message, or null when it's fine. */
export function blockoutProblem(r: DayRange, todayKey: string): string | null {
	if (r.endsOn < r.startsOn) return "The last day can't be before the first.";
	if (r.endsOn < todayKey) return "Those dates have already passed.";
	if (r.startsOn > addDays(todayKey, 2 * 366))
		return "Pick dates in the next two years.";
	const span =
		(Date.parse(`${r.endsOn}T00:00:00Z`) -
			Date.parse(`${r.startsOn}T00:00:00Z`)) /
			86400000 +
		1;
	if (span > MAX_BLOCKOUT_DAYS) return "A blockout can be a year at most.";
	return null;
}

/** "Dec 24" or "Dec 24 – Jan 2" (or with years when they differ). */
export function rangeText(r: DayRange): string {
	const d = (key: string, year: boolean) =>
		new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", {
			timeZone: "UTC",
			month: "short",
			day: "numeric",
			...(year ? { year: "numeric" } : {}),
		});
	const crossYear = r.startsOn.slice(0, 4) !== r.endsOn.slice(0, 4);
	if (r.startsOn === r.endsOn) return d(r.startsOn, false);
	return `${d(r.startsOn, crossYear)} – ${d(r.endsOn, crossYear)}`;
}

export type CandidateFacts = {
	blockedOut: boolean;
	/** Other spots that day: on this plan, or another service that day. */
	sameDay: ReadonlyArray<{ positionName: string; samePlan: boolean }>;
	/** Times scheduled (not declined) in the RECENT_DAYS before this one. */
	recentCount: number;
	/** They already said no to this position on this plan. */
	declinedHere: boolean;
};

/** Short warnings next to a name while scheduling (most serious first). */
export function scheduleWarnings(f: CandidateFacts): string[] {
	const out: string[] = [];
	if (f.blockedOut) out.push("blocked out");
	if (f.declinedHere) out.push("declined this");
	for (const s of f.sameDay) {
		out.push(
			s.samePlan
				? `already ${s.positionName}`
				: `serving another service (${s.positionName})`,
		);
	}
	if (f.recentCount >= BUSY_COUNT) {
		out.push(`served ${f.recentCount}× in 4 weeks`);
	}
	return out;
}

/** "Mike Thompson — blocked out, already Greeter" */
export function optionLabel(name: string, warnings: ReadonlyArray<string>) {
	return warnings.length ? `${name} — ${warnings.join(", ")}` : name;
}

export type TeammateRow = {
	personId: string;
	firstName: string;
	nickname: string | null;
	birthdate: Date | null;
	positionName: string;
	status: "unconfirmed" | "confirmed" | "declined";
};

/**
 * Who a volunteer sees serving with them (pastor, Dec 10 2026): adults'
 * first names and positions. Never anyone 18 or under, never someone
 * who declined, never themselves.
 */
export function visibleTeammates(
	rows: ReadonlyArray<TeammateRow>,
	selfPersonId: string,
	today: Date,
): { firstName: string; positionName: string }[] {
	return rows
		.filter(
			(r) =>
				r.personId !== selfPersonId &&
				r.status !== "declined" &&
				!isProtectedMinor(r.birthdate, today),
		)
		.map((r) => ({
			firstName: r.nickname || r.firstName,
			positionName: r.positionName,
		}))
		.sort(
			(a, b) =>
				a.positionName.localeCompare(b.positionName) ||
				a.firstName.localeCompare(b.firstName),
		);
}

/** The reminder goes out two church-days before they serve. */
export function servingReminderDue(
	serviceDayKey: string,
	todayKey: string,
): boolean {
	return addDays(todayKey, 2) === serviceDayKey;
}

// ─── Messages ──────────────────────────────────────────────────────────────

export type SpotText = {
	planTitle: string;
	positionName: string;
	/** "Sunday, December 14, 2026 at 9:00 AM" */
	when: string;
	origin: string;
	/** Set when writing to a parent about their child's spot. */
	childName?: string;
};

const who = (s: SpotText) => (s.childName ? `${s.childName} is` : "You're");

export function scheduledEmail(s: SpotText) {
	return {
		subject: `${s.childName ? `${s.childName} is` : "You're"} scheduled: ${s.positionName} — ${s.planTitle}`,
		text: `${who(s)} scheduled to serve.\n\n${s.planTitle}\n${s.when}\nPosition: ${s.positionName}\n\nPlease accept or decline: ${s.origin}${SERVING_PATH}${SIGN_OFF}`,
	};
}

export function scheduledPayload(s: SpotText): PushPayload {
	return {
		title: clip(`${who(s)} scheduled: ${s.positionName}`, 60),
		body: clip(`${s.planTitle} · ${s.when}. Tap to accept or decline.`, 160),
		url: SERVING_PATH,
		tag: "serving",
	};
}

export function reminderEmail(s: SpotText) {
	return {
		subject: `Reminder: ${s.childName ? `${s.childName} is` : "you're"} serving ${s.positionName} — ${s.planTitle}`,
		text: `Thank you for serving! A reminder:\n\n${s.planTitle}\n${s.when}\nPosition: ${s.positionName}\n\nCan't make it anymore? Let us know: ${s.origin}${SERVING_PATH}${SIGN_OFF}`,
	};
}

export function reminderPayload(s: SpotText): PushPayload {
	return {
		title: clip(`Serving soon: ${s.positionName}`, 60),
		body: clip(
			`${s.childName ? `${s.childName}: ` : ""}${s.planTitle} · ${s.when}`,
			160,
		),
		url: SERVING_PATH,
		tag: "serving-reminder",
	};
}

export type DeclineText = {
	/** Adult's name, or null for someone 18 or under (never named). */
	personName: string | null;
	planId: string;
	planTitle: string;
	positionName: string;
	when: string;
	origin: string;
};

export function declineLine(d: DeclineText): string {
	return `${d.personName ?? "A youth volunteer"} can't serve ${d.positionName} at ${d.planTitle} (${d.when}).`;
}

export function declineEmail(d: DeclineText) {
	return {
		subject: `Open spot: ${d.positionName} — ${d.planTitle}`,
		text: `${declineLine(d)}\n\nFind someone else: ${d.origin}/services/${d.planId}${SIGN_OFF}`,
	};
}

export function declinePayload(d: DeclineText): PushPayload {
	return {
		title: clip(`Open spot: ${d.positionName}`, 60),
		body: clip(declineLine(d), 160),
		url: `/services/${d.planId}`,
		tag: `decline-${d.planId}`,
	};
}
