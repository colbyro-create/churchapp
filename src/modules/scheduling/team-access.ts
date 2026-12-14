// Own-team access for serve team leaders (docs/07 § 95).
//
// Staff and schedulers pass on their usual permission. Anyone else passes
// only for a team they lead (scoped `team.lead`). Not a server-action file.

import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import type { Permission } from "@/lib/auth/permissions";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

/** Allows `perm` holders, or a leader of `teamId`. */
export async function requireTeamAccess(
	user: AppUser,
	perm: Permission,
	teamId: string | null | undefined,
): Promise<void> {
	if (can(user, perm)) return;
	if (!teamId) {
		requirePermission(user, perm);
		return;
	}
	// Must really lead this team: the Services "edit" tick lets someone
	// schedule, not change a team's positions or settings.
	const blocked =
		user.servicesAccess === "none" || user.servicesAccess === "member";
	const leads =
		user.personId && !blocked
			? await db.teamLeader.findFirst({
					where: {
						ministryId: teamId,
						personId: user.personId,
						ministry: { isActive: true },
					},
					select: { id: true },
				})
			: null;
	if (!leads) throw new ForbiddenError(perm);
	requirePermission(user, "team.lead", {
		leaderPersonIds: [user.personId ?? ""],
	});
}

/** The team a position belongs to (its default team). */
export async function teamOfPosition(positionId: string): Promise<string> {
	const p = await db.teamPosition.findUnique({
		where: { id: positionId },
		select: { defaultMinistryId: true },
	});
	if (!p) throw new NotFoundError("Position", positionId);
	return p.defaultMinistryId ?? "";
}

/** Same as requireTeamAccess, for a position's team. */
export async function requirePositionAccess(
	user: AppUser,
	perm: Permission,
	positionId: string,
): Promise<void> {
	if (can(user, perm)) return;
	await requireTeamAccess(user, perm, await teamOfPosition(positionId));
}

/** Team ids a non-scheduler may see in leader-app Services (null = all). */
export function scopedTeamIds(user: AppUser): string[] | null {
	if (can(user, "serviceplan.assign")) return null;
	return user.ledTeamIds ?? [];
}
