// Who may see a group's events (docs/07 § 39): leader-app group viewers,
// the group's leaders, its active members, and the families of members
// (a parent sees their child's group meetings).
import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, type GroupResource } from "@/lib/auth/permissions";
import { familyFor } from "@/modules/registrations/family";

export async function eventAccess(
	user: AppUser,
	resource: GroupResource,
	today = new Date(),
) {
	const family = await familyFor(user.personId, today);
	const familyIds = new Set(family.map((f) => f.id));
	const lead = can(user, "group.lead", resource);
	const see =
		lead ||
		can(user, "group.view") ||
		can(user, "group.roster", resource) ||
		resource.memberPersonIds.some((p) => familyIds.has(p));
	return { see, lead, family, familyIds };
}
