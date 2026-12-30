// Serve team options and leaders (docs/07 § 63). Pure: the choices shown on
// a team's Settings tab, who sees whom, when a gap alert is due, and the text
// of the messages. No I/O.

import { addDays } from "@/modules/groups/events-rules";
import { clip, type PushPayload } from "@/modules/notifications/payload";
import { noteBlock, SERVING_PATH, type SpotText } from "./rules";

const SIGN_OFF = "\n\n— Heart City Church";

export type ReplyTo = "schedulers" | "leaders";
export type ViewerAccess = "full_plan" | "team_only";

export const REPLY_TO_CHOICES: ReadonlyArray<{
	value: ReplyTo;
	label: string;
	help: string;
}> = [
	{
		value: "schedulers",
		label: "Everyone who schedules",
		help: "Staff and leaders who can schedule Services hear about replies.",
	},
	{
		value: "leaders",
		label: "This team's leaders",
		help: "Only the leaders on this team's Leaders tab. If it has none, everyone who schedules.",
	},
];

export const VIEWER_CHOICES: ReadonlyArray<{
	value: ViewerAccess;
	label: string;
	help: string;
}> = [
	{
		value: "full_plan",
		label: "Everyone serving that day",
		help: "In the members app, people see who's serving on every team that service.",
	},
	{
		value: "team_only",
		label: "Only their own team",
		help: "People see only who's serving on this team.",
	},
];

/** Days-ahead choices for gap alerts; null = off. */
export const GAP_DAY_CHOICES: ReadonlyArray<number | null> = [
	null,
	1,
	2,
	3,
	4,
	5,
	7,
	10,
	14,
];

export function gapDaysLabel(n: number | null): string {
	if (n === null) return "Off";
	return n === 1 ? "1 day before" : `${n} days before`;
}

/**
 * A gap alert is due when the service is between today and `days` church
 * days from now (inclusive). Each team hears once per service.
 */
export function gapAlertDue(
	serviceDayKey: string,
	todayKey: string,
	days: number,
): boolean {
	return serviceDayKey >= todayKey && serviceDayKey <= addDays(todayKey, days);
}

export type GapPosition = { name: string; open: number; waiting: number };

/** "Vocals: 1 open, 2 haven't replied" for each position with a gap. */
export function gapLines(rows: ReadonlyArray<GapPosition>): string[] {
	return rows
		.filter((r) => r.open > 0 || r.waiting > 0)
		.map((r) => {
			const bits: string[] = [];
			if (r.open > 0) bits.push(`${r.open} open`);
			if (r.waiting > 0)
				bits.push(
					`${r.waiting} ${r.waiting === 1 ? "hasn't" : "haven't"} replied`,
				);
			return `${r.name}: ${bits.join(", ")}`;
		})
		.sort();
}

export type GapText = {
	teamName: string;
	planTitle: string;
	when: string;
	lines: string[];
	origin: string;
	/** Where the button goes (members app for team leaders, leader app otherwise). */
	path: string;
};

export function gapEmail(g: GapText) {
	return {
		subject: `${g.teamName} needs people: ${g.planTitle}`,
		text: `${g.teamName} still has spots to fill for ${g.planTitle} (${g.when}):\n\n${g.lines.map((l) => `• ${l}`).join("\n")}\n\nSchedule someone: ${g.origin}${g.path}${SIGN_OFF}`,
	};
}

export function gapPayload(g: GapText): PushPayload {
	return {
		title: clip(`${g.teamName} needs people`, 60),
		body: clip(`${g.planTitle} · ${g.when}. ${g.lines.join("; ")}`, 160),
		url: g.path,
		tag: `gap-${g.teamName}`,
	};
}

/** When the team starts spots as Confirmed: a heads-up, nothing to answer. */
export function confirmedEmail(s: SpotText) {
	const who = s.childName ? `${s.childName} is` : "You're";
	return {
		subject: `${who} on the schedule: ${s.positionName} — ${s.planTitle}`,
		text: `${who} on the schedule to serve.\n\n${s.planTitle}\n${s.when}\nPosition: ${s.positionName}${noteBlock(s)}\n\nCan't make it? Let us know: ${s.origin}${SERVING_PATH}${SIGN_OFF}`,
	};
}

export function confirmedPayload(s: SpotText): PushPayload {
	const who = s.childName ? `${s.childName} is` : "You're";
	return {
		title: clip(`${who} on the schedule: ${s.positionName}`, 60),
		body: clip(`${s.planTitle} · ${s.when}`, 160),
		url: SERVING_PATH,
		tag: "serving",
	};
}

export type AcceptText = {
	/** Adult's name, or null for someone 18 or under (never named). */
	personName: string | null;
	planTitle: string;
	positionName: string;
	when: string;
	origin: string;
	path: string;
};

export function acceptLine(a: AcceptText): string {
	return `${a.personName ?? "A youth volunteer"} accepted ${a.positionName} at ${a.planTitle} (${a.when}).`;
}

export function acceptEmail(a: AcceptText) {
	return {
		subject: `Accepted: ${a.positionName} — ${a.planTitle}`,
		text: `${acceptLine(a)}\n\nSee the schedule: ${a.origin}${a.path}${SIGN_OFF}`,
	};
}

export function acceptPayload(a: AcceptText): PushPayload {
	return {
		title: clip(`Accepted: ${a.positionName}`, 60),
		body: clip(acceptLine(a), 160),
		url: a.path,
		tag: `accept-${a.planTitle}`,
	};
}

/**
 * Teams whose people a volunteer may see that day: null = everyone, or only
 * the teams they serve on when every one of those teams is "team only".
 * (Serving on any "everyone" team shows the whole day.)
 */
export function visibleTeamIds(
	myTeams: ReadonlyArray<{ id: string | null; viewerAccess: ViewerAccess }>,
): Set<string> | null {
	if (!myTeams.length) return null;
	if (myTeams.some((t) => t.id === null || t.viewerAccess === "full_plan"))
		return null;
	return new Set(myTeams.map((t) => t.id as string));
}
