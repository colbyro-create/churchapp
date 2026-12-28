// Which sections of the leader app this person may open (Browse tiles and
// the section buttons in the top bar). Cosmetic: every page still checks
// its own permission on the server.

import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { usesCongregationApp } from "@/lib/congregation";
import { PRESENT_IN_LEADER_APP } from "@/lib/features";
import { SECTIONS } from "./nav-config";

export function allowedModules(user: AppUser): Record<string, boolean> {
	return {
		// No resource → true only with directory-wide / module-wide access.
		people: can(user, "people.read"),
		calendar: can(user, "calendar.view"),
		services: can(user, "serviceplan.read"),
		// Hidden for now (docs/07 § 131) — flip PRESENT_IN_LEADER_APP.
		present: PRESENT_IN_LEADER_APP && can(user, "present.view"),
		// Everyone with a person record can see open sign-ups.
		registrations: can(user, "registration.view") || Boolean(user.personId),
		groups: can(user, "group.view"),
		"check-ins": can(user, "attendance.view"),
		kids: can(user, "kids.manage"),
		news: can(user, "pages.manage"),
		account: user.role === "admin",
	};
}

/** Section keys for the side menu, phone bar and Home tiles (docs/07 § 117). */
export function leaderSections(user: AppUser): string[] {
	// A member who leads a serve team only gets Services here.
	if (usesCongregationApp(user.role)) return ["services"];
	const ok = allowedModules(user);
	return SECTIONS.map((s) => s.key).filter((k) => ok[k]);
}
