// Asking to join a serve team from the members app (docs/07 § 61). Pure:
// what someone may ask for and the text of the messages. No I/O.

import { clip, type PushPayload } from "@/modules/notifications/payload";
import { SERVING_PATH } from "./rules";

const SIGN_OFF = "\n\n— Heart City Church";
/** Most open requests one person can have at once. */
export const MAX_PENDING = 5;
export const NOTE_MAX = 500;

export type JoinState = "on_team" | "pending" | "can_ask";

/** What the members app shows next to a position. */
export function joinState(t: {
	onRoster: boolean;
	pending: boolean;
}): JoinState {
	if (t.onRoster) return "on_team";
	if (t.pending) return "pending";
	return "can_ask";
}

export type TeamJoinState = "on_team" | "pending" | "can_ask" | "full";

/**
 * One state for a whole team card on Join a team (docs/07 § 88): asked and
 * waiting beats everything, then "can ask" for any spot left, then on the
 * team. "full" = on every position already.
 */
export function teamJoinState(states: JoinState[]): TeamJoinState {
	if (states.includes("pending")) return "pending";
	const onTeam = states.includes("on_team");
	if (states.includes("can_ask")) return onTeam ? "on_team" : "can_ask";
	return onTeam ? "full" : "can_ask";
}

export type RequestText = {
	personName: string;
	teamName: string;
	positionName: string;
	note: string | null;
	origin: string;
	/** Where to decide: the team's Leaders page, or the schedulers' list. */
	path?: string;
};

const REQUESTS_PATH = "/services/teams/requests";

/** Where a team's leaders accept requests in the members app (§ 88). */
export const leadTeamPath = (teamId: string) =>
	`/my/serving/team?team=${teamId}&view=team`;

/** To the team's leaders (or schedulers): someone wants to serve. */
export function requestAlertEmail(r: RequestText) {
	return {
		subject: `Wants to serve: ${r.personName} — ${r.positionName}`,
		text: `${r.personName} asked to join ${r.teamName} as ${r.positionName}.${r.note ? `\n\nThey wrote: "${r.note}"` : ""}\n\nAccept or decline: ${r.origin}${r.path ?? REQUESTS_PATH}${SIGN_OFF}`,
	};
}

export function requestAlertPayload(r: RequestText): PushPayload {
	return {
		title: clip(`Wants to serve: ${r.positionName}`, 60),
		body: clip(`${r.personName} asked to join ${r.teamName}.`, 160),
		url: r.path ?? REQUESTS_PATH,
		tag: "serve-requests",
	};
}

export type DecisionText = {
	firstName: string;
	teamName: string;
	positionName: string;
	approved: boolean;
	origin: string;
};

/** To the person who asked. */
export function decisionEmail(d: DecisionText) {
	return d.approved
		? {
				subject: `You're on the ${d.teamName} team!`,
				text: `Hi ${d.firstName},\n\nWelcome to ${d.teamName} as ${d.positionName}! When a leader schedules you, you'll get a message to accept or decline.\n\nSet how often you'd like to serve and dates you can't: ${d.origin}${SERVING_PATH}${SIGN_OFF}`,
			}
		: {
				subject: `About serving on ${d.teamName}`,
				text: `Hi ${d.firstName},\n\nThank you for offering to serve as ${d.positionName}! It isn't a fit right now, but a leader may reach out. There are lots of ways to serve: ${d.origin}${SERVING_PATH}/join${SIGN_OFF}`,
			};
}

export function decisionPayload(d: DecisionText): PushPayload {
	return d.approved
		? {
				title: clip(`You're on ${d.teamName}!`, 60),
				body: clip(`Welcome to the team as ${d.positionName}.`, 160),
				url: SERVING_PATH,
				tag: "serve-request",
			}
		: {
				title: clip(`About serving on ${d.teamName}`, 60),
				body: "Thank you for offering. Tap to see other ways to serve.",
				url: `${SERVING_PATH}/join`,
				tag: "serve-request",
			};
}
