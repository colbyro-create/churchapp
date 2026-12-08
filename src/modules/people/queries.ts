// People reads.
//
// Default filter: `deletedAt: null`. Admin-only "include deleted" path isn't
// wired yet — add it when the admin trash UI ships.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff, notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";

export type PersonListRow = {
	id: string;
	firstName: string;
	lastName: string;
	email: string | null;
	phone: string | null;
	campus: { id: string; name: string };
};

export type PersonDetail = {
	id: string;
	firstName: string;
	lastName: string;
	email: string | null;
	phone: string | null;
	birthdate: Date | null;
	userId: string | null;
	campus: { id: string; name: string };
	household: {
		id: string;
		name: string;
		members: Array<{ id: string; firstName: string; lastName: string }>;
	} | null;
};

/**
 * List non-deleted people. Simple name/email search via case-insensitive
 * `contains` across firstName, lastName, email. No pagination yet — the
 * seeded directory is 8 rows; a real cursor-paginator lands when the
 * directory grows past the limit. See docs/06 § API conventions.
 */
export async function listPeople(
	user: AppUser,
	opts: { search?: string; today?: Date } = {},
): Promise<PersonListRow[]> {
	// No resource → only roles with directory access pass (members don't).
	requirePermission(user, "people.read");
	const q = opts.search?.trim();
	const hideMinors = !can(user, "people.read_minors");
	return db.person.findMany({
		where: {
			deletedAt: null,
			...(hideMinors ? { AND: [notMinorWhere(opts.today ?? new Date())] } : {}),
			...(q
				? {
						OR: [
							{ firstName: { contains: q, mode: "insensitive" } },
							{ lastName: { contains: q, mode: "insensitive" } },
							{ email: { contains: q, mode: "insensitive" } },
						],
					}
				: {}),
		},
		orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
		take: 100,
		select: {
			id: true,
			firstName: true,
			lastName: true,
			email: true,
			phone: true,
			campus: { select: { id: true, name: true } },
		},
	});
}

/**
 * Fetch a single non-deleted person with related campus + household.
 *
 * Members/volunteers may read themselves and their own household; directory
 * roles may read anyone. Children (18 and under) outside the viewer's own
 * household are only visible to admins + staff — for everyone else the
 * record behaves as if it doesn't exist (returns null → 404).
 */
export async function getPerson(
	user: AppUser,
	id: string,
	{ today = new Date() }: { today?: Date } = {},
): Promise<PersonDetail | null> {
	const person = await db.person.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			firstName: true,
			lastName: true,
			email: true,
			phone: true,
			birthdate: true,
			userId: true,
			campus: { select: { id: true, name: true } },
			household: {
				select: {
					id: true,
					name: true,
					members: {
						where: { deletedAt: null },
						select: {
							id: true,
							firstName: true,
							lastName: true,
							birthdate: true,
						},
						orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
					},
				},
			},
		},
	});
	if (!person) return null;

	const resource = {
		id: person.id,
		householdPersonIds: person.household?.members.map((m) => m.id) ?? [],
	};
	requirePermission(user, "people.read", resource);

	const inOwnHousehold =
		user.personId !== null &&
		(person.id === user.personId ||
			resource.householdPersonIds.includes(user.personId));
	const isMinor =
		person.birthdate !== null && person.birthdate > minorBirthdateCutoff(today);
	const seesMinors = inOwnHousehold || can(user, "people.read_minors");
	if (isMinor && !seesMinors) return null;

	const cutoff = minorBirthdateCutoff(today);
	return {
		...person,
		household: person.household
			? {
					...person.household,
					// Hide children's names from viewers who can't see children.
					members: person.household.members
						.filter(
							(m) =>
								seesMinors || m.birthdate === null || m.birthdate <= cutoff,
						)
						.map(({ birthdate: _b, ...m }) => m),
				}
			: null,
	};
}
