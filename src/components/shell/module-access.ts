// Which sections of the leader app this person may open (Browse tiles and
// the section buttons in the top bar). Cosmetic: every page still checks
// its own permission on the server.

import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

export function allowedModules(user: AppUser): Record<string, boolean> {
	return {
		// No resource → true only with directory-wide / module-wide access.
		people: can(user, "people.read"),
		calendar: can(user, "calendar.view"),
		services: can(user, "serviceplan.read"),
		// Everyone with a person record can see open sign-ups.
		registrations: can(user, "registration.view") || Boolean(user.personId),
		groups: can(user, "group.view"),
		"check-ins": can(user, "attendance.view"),
		news: can(user, "pages.manage"),
		account: user.role === "admin",
	};
}
