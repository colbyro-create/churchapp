// Pure rules for a profile's Permissions page (docs/07 § 137). No DB.
//
// Planning Center-style: each area of the leader app (People, Calendar,
// Services, …) has its own level for one person. Admins and staff have full
// access to every area automatically; everyone else has none until given.

import type { AppModule, GrantLevel } from "@prisma/client";

export type AreaChoice = "none" | GrantLevel;
export type AccessRole = "admin" | "staff" | "leader" | "volunteer" | "member";
export type AreaGrants = Record<AppModule, AreaChoice>;

/** Areas in the order the page lists them. */
export const AREAS: readonly AppModule[] = [
	"people",
	"calendar",
	"checkins",
	"groups",
	"registrations",
	"services",
	"prayer",
	"kids",
	"present",
];

export const AREA_LABEL: Record<AppModule, string> = {
	people: "People",
	calendar: "Calendar",
	checkins: "Check-ins",
	groups: "Groups",
	registrations: "Registrations",
	services: "Services",
	prayer: "Prayer requests",
	kids: "Kids lessons",
	present: "Production (lighting + slides)",
};

/** Levels offered per area (Present has only two). */
export function areaChoices(area: AppModule): AreaChoice[] {
	if (area === "present" || area === "kids") return ["none", "view", "edit"];
	if (area === "prayer") return ["none", "view", "manage"];
	return ["none", "view", "edit", "manage"];
}

export function choiceLabel(area: AppModule, c: AreaChoice): string {
	if (c === "none") return "No access";
	if (area === "present" || area === "kids")
		return c === "view" ? "Viewer" : "Editor";
	if (area === "prayer") return c === "manage" ? "Manager" : "Prayer partner";
	return { view: "Viewer", edit: "Editor", manage: "Manager" }[c];
}

/** What a level lets someone do in an area, in plain words. */
export function choiceHelp(area: AppModule, c: AreaChoice): string {
	if (c === "none") return "Can't open this area.";
	const things: Record<AppModule, [string, string, string]> = {
		people: [
			"See adults' profiles and lists.",
			"Also add and change profiles, tags, notes and workflow cards.",
			"Also set up lists, fields, forms and workflows.",
		],
		calendar: [
			"See the church calendar and rooms.",
			"Also add and change events (new ones may need approval).",
			"Also approve events and manage calendars and rooms.",
		],
		checkins: [
			"See attendance.",
			"Also run the kids station and enter headcounts.",
			"Also set up check-in events, rooms, stations and labels.",
		],
		groups: [
			"See every group.",
			"Also change groups and their members.",
			"Also add and remove groups and group types.",
		],
		registrations: [
			"See sign-ups and rosters.",
			"Also change sign-ups, record payments and check people in.",
			"Also create, publish and delete registrations.",
		],
		services: [
			"See plans and teams.",
			"Also change plans and schedule people.",
			"Also manage teams, service types and templates.",
		],
		prayer: [
			"Read members' prayer requests and mark them prayed for.",
			"Read members' prayer requests and mark them prayed for.",
			"Also archive requests.",
		],
		kids: [
			"See the kids lessons in the members app like any parent.",
			"Also add each week's lesson, files and links for parents.",
			"Also add each week's lesson, files and links for parents.",
		],
		present: [
			"Run the slides and the lights on Sunday.",
			"Also build slides, edit songs, upload media and set up lights and looks.",
			"Also build slides, edit songs, upload media and set up lights and looks.",
		],
	};
	const [v, e, m] = things[area];
	return c === "view" ? v : c === "edit" ? e : m;
}

export const ROLE_LABEL: Record<AccessRole, string> = {
	admin: "Admin",
	staff: "Staff",
	leader: "Leader",
	volunteer: "Volunteer",
	member: "Member",
};

export const ROLE_HELP: Record<AccessRole, string> = {
	admin: "Full access to every area, plus users, roles and settings.",
	staff: "Full access to every area. Children are visible to staff.",
	leader: "Only the areas you give below.",
	volunteer: "View-only for the areas you give below.",
	member: "The members app only: their own info and family.",
};

/** Admins and staff get every area automatically. */
export function hasFullAccess(role: string): boolean {
	return role === "admin" || role === "staff";
}

export function anyArea(grants: Partial<AreaGrants>): boolean {
	return Object.values(grants).some((g) => g !== undefined && g !== "none");
}

/**
 * The role to save. A member given any area becomes a leader (members don't
 * use areas). Admin / staff areas are ignored (they have everything).
 */
export function effectiveRole(
	chosen: AccessRole,
	grants: Partial<AreaGrants>,
): AccessRole {
	if (chosen === "member" && anyArea(grants)) return "leader";
	return chosen;
}

/** Grants to store: none for admin / staff / member (they don't use them). */
export function grantsToStore(
	role: AccessRole,
	grants: Partial<AreaGrants>,
): Partial<Record<AppModule, GrantLevel>> {
	if (role !== "leader" && role !== "volunteer") return {};
	const out: Partial<Record<AppModule, GrantLevel>> = {};
	for (const a of AREAS) {
		const g = grants[a];
		if (!g || g === "none") continue;
		// Present and Kids have only view / edit; Prayer only view / manage.
		out[a] =
			(a === "present" || a === "kids") && g === "manage"
				? "edit"
				: a === "prayer" && g === "edit"
					? "view"
					: g;
	}
	return out;
}

/** Read an invite's stored grants JSON safely. */
export function readInviteGrants(
	raw: unknown,
): Partial<Record<AppModule, GrantLevel>> {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
	const out: Partial<Record<AppModule, GrantLevel>> = {};
	for (const a of AREAS) {
		const v = (raw as Record<string, unknown>)[a];
		if (v === "view" || v === "edit" || v === "manage") out[a] = v;
	}
	return out;
}
