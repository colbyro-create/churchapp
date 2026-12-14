// Who a signed-in person may sign up (docs/07 § 31): themselves, plus
// everyone in a household where they're a grown-up (head, spouse, adult).
// Worked out on the server only — feeds `registration.signup`.

import "server-only";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";

export type FamilyMember = {
	id: string;
	name: string;
	isChild: boolean;
	householdId: string | null;
	isSelf: boolean;
};

const GROWN_UP = ["head", "spouse", "adult"] as const;

export async function familyFor(
	personId: string | null,
	today = new Date(),
): Promise<FamilyMember[]> {
	if (!personId) return [];
	const me = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: {
			id: true,
			firstName: true,
			nickname: true,
			lastName: true,
			birthdate: true,
			householdMemberships: {
				where: { role: { in: [...GROWN_UP] }, household: { deletedAt: null } },
				select: {
					householdId: true,
					household: {
						select: {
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
					},
				},
			},
		},
	});
	if (!me) return [];
	const name = (p: {
		firstName: string;
		nickname: string | null;
		lastName: string;
	}) => `${p.nickname || p.firstName} ${p.lastName}`.trim();
	const out = new Map<string, FamilyMember>();
	const firstHousehold = me.householdMemberships[0]?.householdId ?? null;
	out.set(me.id, {
		id: me.id,
		name: name(me),
		isChild: isProtectedMinor(me.birthdate, today),
		householdId: firstHousehold,
		isSelf: true,
	});
	for (const m of me.householdMemberships) {
		for (const x of m.household.memberships) {
			if (out.has(x.person.id)) continue;
			out.set(x.person.id, {
				id: x.person.id,
				name: name(x.person),
				isChild: isProtectedMinor(x.person.birthdate, today),
				householdId: m.householdId,
				isSelf: false,
			});
		}
	}
	return [...out.values()];
}

/** The household this person is a grown-up in (where they may add a child). */
export async function myGrownUpHouseholdId(
	personId: string | null,
): Promise<string | null> {
	const fam = await familyFor(personId);
	return fam.find((f) => f.isSelf)?.householdId ?? null;
}
