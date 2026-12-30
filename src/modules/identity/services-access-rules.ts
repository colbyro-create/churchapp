// Pure: what Services access an account ends up with (docs/07 § 96).

import type { AppRole, ServicesAccessLevel } from "@/lib/auth/get-current-user";

export const SERVICES_LEVELS: readonly ServicesAccessLevel[] = [
	"auto",
	"none",
	"member",
	"full",
];

export const LEVEL_LABEL: Record<ServicesAccessLevel, string> = {
	auto: "Automatic (from their teams)",
	none: "No Services access",
	member: "Team member only",
	full: "All of Services",
};

export const LEVEL_HELP: Record<ServicesAccessLevel, string> = {
	auto: "Recommended. On a team = team member. In a team's Team leaders = team leader of that team. Taken off = access goes away.",
	none: "Can't see any schedules. They can still ask to join a serve team.",
	member:
		"Their own schedule, days off and open shifts only — even if they're listed as a team leader.",
	full: "Everything in Services, like staff: every team, the scheduler, plans and the order of service.",
};

export function isServicesLevel(v: unknown): v is ServicesAccessLevel {
	return SERVICES_LEVELS.includes(v as ServicesAccessLevel);
}

/** One plain sentence: what this account can do in Services right now. */
export function accessSummary(input: {
	role: AppRole;
	level: ServicesAccessLevel;
	leads: string[];
	onTeams: string[];
	servicesGrant: "view" | "edit" | "manage" | null;
}): string {
	const { role, level, leads, onTeams, servicesGrant } = input;
	const list = (names: string[]) => names.join(", ");
	if (role === "admin") return "Everything (admin).";
	if (level === "full") return "All of Services (set by hand).";
	if (level === "none") {
		return "No Services access (set by hand). They can only ask to join a team.";
	}
	if (level === "member") {
		return leads.length
			? `Team member only (set by hand) — leader rights for ${list(leads)} are switched off.`
			: "Team member only (set by hand): their own schedule, days off and open shifts.";
	}
	if (role === "staff" || role === "planner") return "All of Services (staff).";
	const parts: string[] = [];
	if (leads.length) parts.push(`Team leader of ${list(leads)}`);
	const memberOnly = onTeams.filter((t) => !leads.includes(t));
	if (memberOnly.length) parts.push(`team member on ${list(memberOnly)}`);
	if (servicesGrant && (role === "leader" || role === "volunteer")) {
		parts.push(`Services "${servicesGrant}" from Settings → Users`);
	}
	if (parts.length === 0) {
		return "No Services access yet — add them to a team, or pick a level below.";
	}
	const text = parts.join("; ");
	return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
