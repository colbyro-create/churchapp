// People reads.
//
// Default filter: `deletedAt: null`. Admin-only "include deleted" path isn't
// wired yet — add it when the admin trash UI ships.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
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
	opts: { search?: string } = {},
): Promise<PersonListRow[]> {
	requirePermission(user, "people.read");
	const q = opts.search?.trim();
	return db.person.findMany({
		where: {
			deletedAt: null,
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

/** Fetch a single non-deleted person with related campus + household. */
export async function getPerson(
	user: AppUser,
	id: string,
): Promise<PersonDetail | null> {
	requirePermission(user, "people.read");
	return db.person.findFirst({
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
						select: { id: true, firstName: true, lastName: true },
						orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
					},
				},
			},
		},
	});
}
