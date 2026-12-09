// Household reads.
import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import type { HouseholdRoleValue } from "./schema";

export type HouseholdManageView = {
	id: string;
	name: string;
	primaryPersonId: string | null;
	members: Array<{
		id: string;
		firstName: string;
		nickname: string | null;
		lastName: string;
		role: HouseholdRoleValue;
	}>;
};

const ROLE_ORDER: Record<HouseholdRoleValue, number> = {
	head: 0,
	spouse: 1,
	adult: 2,
	child: 3,
	other: 4,
};

/**
 * Household with members and roles, for the manage page. Children are left
 * out for viewers who can't see them (`people.read_minors`).
 */
export async function getHouseholdForManage(
	user: AppUser,
	id: string,
	{ today = new Date() }: { today?: Date } = {},
): Promise<HouseholdManageView | null> {
	requirePermission(user, "household.manage");
	const household = await db.household.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			name: true,
			primaryPersonId: true,
			memberships: {
				where: { person: { deletedAt: null } },
				select: {
					role: true,
					person: {
						select: {
							id: true,
							firstName: true,
							nickname: true,
							lastName: true,
							birthdate: true,
						},
					},
				},
			},
		},
	});
	if (!household) return null;
	const cutoff = minorBirthdateCutoff(today);
	const seesMinors = can(user, "people.read_minors");
	return {
		id: household.id,
		name: household.name,
		primaryPersonId: household.primaryPersonId,
		members: household.memberships
			.filter(
				(m) =>
					seesMinors ||
					m.person.birthdate === null ||
					m.person.birthdate <= cutoff,
			)
			.map(({ role, person: { birthdate: _b, ...p } }) => ({ ...p, role }))
			.sort(
				(a, b) =>
					ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
					a.firstName.localeCompare(b.firstName),
			),
	};
}
