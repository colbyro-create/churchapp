// Congregation app routing rules (docs/07 § 33). Pure — no DB, no Next.
//
// Members use the congregation app at /my (my.heartcitychurch.net). Every
// other role uses the leader app and can also open /my for themselves.

import type { AppRole } from "@/lib/auth/get-current-user";

export const MY_HOME = "/my";

/**
 * Request header set by src/proxy.ts with the opened path, so the leader-app
 * layout can send a member to the matching congregation page.
 */
export const PATH_HEADER = "x-hc-path";

/** Only members are sent to the congregation app. */
export function usesCongregationApp(role: AppRole): boolean {
	return role === "member";
}

/** May open leader-app Services: leads a serve team (docs/07 § 95). */
export function leadsATeam(user: {
	ledTeamIds?: string[];
	servicesAccess?: string;
}): boolean {
	// Includes someone given all of Services by hand (§ 96).
	return (user.ledTeamIds?.length ?? 0) > 0 || user.servicesAccess === "full";
}

/**
 * Leader-app Services pages a member who leads a serve team may open
 * (docs/07 § 95). Each page still checks permissions itself.
 */
export function isServicesPath(path: string): boolean {
	const clean = path.split(/[?#]/)[0] ?? "";
	return clean === "/services" || clean.startsWith("/services/");
}

/**
 * Where a member who opened a leader-app address should land instead —
 * keeps links from emails and the public pages working.
 */
export function memberDestination(
	path: string,
	personId: string | null,
): string {
	const clean = path.split(/[?#]/)[0] ?? "";
	const signup = /^\/registrations\/([^/]+)\/?$/.exec(clean);
	if (signup) return `${MY_HOME}/signups/${signup[1]}`;
	if (clean.startsWith("/registrations")) return `${MY_HOME}/events`;
	if (clean.startsWith("/households")) return `${MY_HOME}/family`;
	const person = /^\/people\/([^/]+)/.exec(clean);
	if (person) {
		return person[1] === personId ? `${MY_HOME}/profile` : `${MY_HOME}/family`;
	}
	return MY_HOME;
}

/**
 * A "come back here" path sent by a congregation form. Only plain /my paths
 * are accepted, so a form can't be used to bounce someone off-site.
 */
export function safeMyReturn(value: unknown): string | null {
	if (typeof value !== "string") return null;
	if (value !== MY_HOME && !value.startsWith(`${MY_HOME}/`)) return null;
	if (!/^\/my(\/[A-Za-z0-9_-]+)*\/?(\?[A-Za-z0-9=&_-]*)?$/.test(value)) {
		return null;
	}
	return value;
}

/** Hostnames that open the congregation app at "/". */
export function isCongregationHost(host: string | null): boolean {
	if (!host) return false;
	return host.toLowerCase().split(":")[0]?.startsWith("my.") ?? false;
}

/** Heart City Present address (docs/07 § 125). */
export const PRESENT_HOME = "/present";

/** present.heartcitychurch.net opens Heart City Present. */
export function isPresentHost(host: string | null): boolean {
	if (!host) return false;
	return host.toLowerCase().split(":")[0]?.startsWith("present.") ?? false;
}
