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
	/** Their "up to N a month" (docs/07 § 60) and spots that month so far. */
	maxPerMonth?: number | null;
	monthCount?: number;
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
	if (
		f.maxPerMonth != null &&
		f.monthCount != null &&
		f.monthCount >= f.maxPerMonth
	) {
		out.push(`asked for ${f.maxPerMonth}× a month (has ${f.monthCount})`);
	} else if (f.recentCount >= BUSY_COUNT) {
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
	/** Optional words from the scheduler (docs/07 § 146). */
	note?: string;
};

/** The scheduler's note, as a paragraph for the email (or nothing). */
export function noteBlock(s: { note?: string }): string {
	const n = s.note?.trim();
	return n ? `\n\nA note from the church:\n${n}` : "";
}

const who = (s: SpotText) => (s.childName ? `${s.childName} is` : "You're");

export function scheduledEmail(s: SpotText) {
	return {
		subject: `${s.childName ? `${s.childName} is` : "You're"} scheduled: ${s.positionName} — ${s.planTitle}`,
		text: `${who(s)} scheduled to serve.\n\n${s.planTitle}\n${s.when}\nPosition: ${s.positionName}${noteBlock(s)}\n\nPlease accept or decline: ${s.origin}${SERVING_PATH}${SIGN_OFF}`,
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
	/** What happened next, from the team's "can't serve" setting. */
	outcome?: DeclineOutcome;
	/** Link path; defaults to the plan in the leader app. */
	path?: string;
};

export function declineLine(d: DeclineText): string {
	return `${d.personName ?? "A youth volunteer"} can't serve ${d.positionName} at ${d.planTitle} (${d.when}).`;
}

/** Leaders still need to act unless someone was asked to cover. */
function stillOpen(d: DeclineText): boolean {
	const o = d.outcome;
	return !o || o.kind === "leader" || o.kind === "open_to_team" || !o.coverName;
}

export function declineEmail(d: DeclineText) {
	const next = outcomeLine(d.outcome ?? { kind: "leader" });
	return {
		subject: `${stillOpen(d) ? "Open spot" : "Covered"}: ${d.positionName} — ${d.planTitle}`,
		text: `${declineLine(d)}\n${next}\n\nSee the service: ${d.origin}${d.path ?? `/services/${d.planId}`}${SIGN_OFF}`,
	};
}

export function declinePayload(d: DeclineText): PushPayload {
	return {
		title: clip(
			`${stillOpen(d) ? "Open spot" : "Covered"}: ${d.positionName}`,
			60,
		),
		body: clip(
			`${declineLine(d)} ${outcomeLine(d.outcome ?? { kind: "leader" })}`,
			160,
		),
		url: d.path ?? `/services/${d.planId}`,
		tag: `decline-${d.planId}`,
	};
}

// ─── When someone can't serve (docs/07 § 48) ───────────────────────────────

export type DeclineMode = "leader" | "replacement" | "open_to_team" | "auto";

export const DECLINE_MODES: ReadonlyArray<{
	value: DeclineMode;
	label: string;
	help: string;
}> = [
	{
		value: "leader",
		label: "Leaders find someone",
		help: "Leaders get an alert and schedule someone else.",
	},
	{
		value: "replacement",
		label: "Volunteer picks a replacement",
		help: "The person who can't make it picks a teammate on the same position to ask. Leaders are told.",
	},
	{
		value: "open_to_team",
		label: "Open to the team",
		help: "Everyone on that position gets an alert, and the first to take it gets the spot. Leaders are told.",
	},
	{
		value: "auto",
		label: "Ask the next person automatically",
		help: "The app asks the best-fit person on that position: not blocked out, not serving that day, served least lately. Leaders are told.",
	},
];

export function declineModeLabel(mode: DeclineMode): string {
	return DECLINE_MODES.find((m) => m.value === mode)?.label ?? mode;
}

export type SpotCandidate = {
	personId: string;
	name: string;
	isMinor: boolean;
	blockedOut: boolean;
	/** Already has a (not declined) spot that church day. */
	servingThatDay: boolean;
	recentCount: number;
};

/**
 * Who self-service may offer a spot to: adults on the position's roster who
 * aren't the person giving it up, aren't blocked out and aren't already
 * serving that day. Youth (18 and under) are scheduled by leaders only.
 */
export function eligibleForSpot(
	c: SpotCandidate,
	excludePersonId: string | null,
): boolean {
	return (
		c.personId !== excludePersonId &&
		!c.isMinor &&
		!c.blockedOut &&
		!c.servingThatDay
	);
}

/** The best-fit person for "ask the next person": served least, then by name. */
export function pickNext(
	candidates: ReadonlyArray<SpotCandidate>,
	excludePersonIds: ReadonlyArray<string>,
): SpotCandidate | null {
	const ok = candidates
		.filter(
			(c) => !excludePersonIds.includes(c.personId) && eligibleForSpot(c, null),
		)
		.sort(
			(a, b) => a.recentCount - b.recentCount || a.name.localeCompare(b.name),
		);
	return ok[0] ?? null;
}

/**
 * Can a team member take an open spot themselves? Only while the position
 * still needs people. With sign-up sheets on, any open spot; with "open to
 * the team", only after someone gave theirs up (docs/07 § 48, § 59).
 */
export function claimAllowed(t: {
	signupsOn: boolean;
	declineMode: DeclineMode;
	open: number;
	anyDeclined: boolean;
}): boolean {
	if (t.open <= 0) return false;
	return t.signupsOn || (t.declineMode === "open_to_team" && t.anyDeclined);
}

/** "Mike T." — enough to tell teammates apart without full names. */
export function shortName(
	firstName: string,
	nickname: string | null,
	lastName: string,
) {
	const last = lastName.trim();
	return `${nickname || firstName}${last ? ` ${last[0]}.` : ""}`;
}

export type OpenSpotText = {
	planTitle: string;
	positionName: string;
	when: string;
	origin: string;
};

export function openSpotEmail(s: OpenSpotText) {
	return {
		subject: `Can you serve? ${s.positionName} — ${s.planTitle}`,
		text: `A ${s.positionName} spot just opened up.\n\n${s.planTitle}\n${s.when}\n\nIf you can take it, tap here — the first person to say yes gets it: ${s.origin}${SERVING_PATH}/open${SIGN_OFF}`,
	};
}

export function openSpotPayload(s: OpenSpotText): PushPayload {
	return {
		title: clip(`Can you serve? ${s.positionName}`, 60),
		body: clip(`${s.planTitle} · ${s.when}. First to say yes gets it.`, 160),
		url: `${SERVING_PATH}/open`,
		tag: "serving-open",
	};
}

/** What leaders are told after a decline, given what happened next. */
export type DeclineOutcome =
	| { kind: "leader" }
	| { kind: "replacement"; coverName: string }
	| { kind: "open_to_team"; asked: number }
	| { kind: "auto"; coverName: string | null };

export function outcomeLine(o: DeclineOutcome): string {
	switch (o.kind) {
		case "leader":
			return "Please schedule someone else.";
		case "replacement":
			return `They asked ${o.coverName} to cover (waiting for a reply).`;
		case "open_to_team":
			return o.asked
				? `We asked ${o.asked} ${o.asked === 1 ? "person" : "people"} on that position; the first to say yes gets it.`
				: "No one else on that position is free, so please schedule someone.";
		case "auto":
			return o.coverName
				? `We asked ${o.coverName} instead (waiting for a reply).`
				: "No one else on that position is free, so please schedule someone.";
	}
}

/** Leaders hear when a team member takes an open spot. */
export function claimedLine(d: {
	personName: string;
	positionName: string;
	planTitle: string;
	when: string;
}) {
	return `${d.personName} signed up for ${d.positionName} at ${d.planTitle} (${d.when}).`;
}

/**
 * The Sundays from today on, for the "tap the Sundays you can't serve" list
 * (pastor, Dec 30 2026), plus any other service days. Pure; sorted.
 */
export function blockoutDayChoices(
	todayKey: string,
	weeks: number,
	extraDays: string[] = [],
): string[] {
	const dow = new Date(`${todayKey}T12:00:00Z`).getUTCDay();
	const first = addDays(todayKey, (7 - dow) % 7);
	const last = addDays(first, (weeks - 1) * 7);
	const days = new Set<string>();
	for (let i = 0; i < weeks; i++) days.add(addDays(first, i * 7));
	for (const d of extraDays) if (d >= todayKey && d <= last) days.add(d);
	return [...days].sort();
}

/** True when a day falls inside any of these ranges. */
export function dayBlocked(day: string, ranges: DayRange[]): boolean {
	return ranges.some((r) => r.startsOn <= day && day <= r.endsOn);
}
