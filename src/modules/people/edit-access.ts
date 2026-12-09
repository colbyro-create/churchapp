// Who may edit a given profile, and how (docs/07 § 4). Mirrors the rules in
// _updatePerson and _updateFamilyMember so photo changes follow the same
// access as the profile itself.
import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { ADULT_HOUSEHOLD_ROLES } from "@/modules/households/schema";

export type ProfileEditAccess = "full" | "own" | "family";

export async function resolveProfileEditAccess(
	user: AppUser,
	personId: string,
	today: Date = new Date(),
): Promise<ProfileEditAccess | null> {
	const person = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: {
			id: true,
			userId: true,
			birthdate: true,
			household: {
				select: {
					id: true,
					deletedAt: true,
					memberships: {
						where: { person: { deletedAt: null } },
						select: { personId: true, role: true },
					},
				},
			},
		},
	});
	if (!person) return null;

	const isSelf = person.userId !== null && person.userId === user.id;
	const isMinor =
		person.birthdate !== null && person.birthdate > minorBirthdateCutoff(today);
	const minorBlocked = isMinor && !isSelf && !can(user, "people.read_minors");

	if (
		!minorBlocked &&
		can(user, "people.update", { id: person.id, userId: person.userId })
	) {
		return can(user, "people.update") ? "full" : "own";
	}

	const household = person.household;
	if (household && household.deletedAt === null) {
		const isChild = household.memberships.some(
			(m) => m.personId === person.id && m.role === "child",
		);
		const resource = {
			householdId: household.id,
			adultPersonIds: household.memberships
				.filter((m) => ADULT_HOUSEHOLD_ROLES.includes(m.role))
				.map((m) => m.personId),
		};
		if (isChild && can(user, "household.family_edit", resource))
			return "family";
	}
	return null;
}
