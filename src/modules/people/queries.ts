// People reads.
//
// Default filter: `deletedAt: null`. Admin-only "include deleted" path isn't
// wired yet — add it when the admin trash UI ships.

import "server-only";
import type { Prisma } from "@prisma/client";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff, notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import type { HouseholdRoleValue } from "@/modules/households/schema";
import type { MissingField } from "@/modules/stats/compute";

export type PersonListRow = {
	id: string;
	firstName: string;
	nickname: string | null;
	lastName: string;
	email: string | null;
	phone: string | null;
	campus: { id: string; name: string };
	membershipStatus: { id: string; name: string } | null;
	householdId: string | null;
	photoKey: string | null;
	/** Active tags (empty when the viewer can't see tags). */
	tags: { id: string; name: string }[];
};

export type MembershipStatusOption = { id: string; name: string };

export type PersonDetail = {
	id: string;
	firstName: string;
	middleName: string | null;
	nickname: string | null;
	lastName: string;
	email: string | null;
	/** Turned off church emails from an email link (docs/07 § 67). */
	emailOptOutAt: Date | null;
	phone: string | null;
	birthdate: Date | null;
	gender: "male" | "female" | "unspecified" | null;
	maritalStatus:
		| "single"
		| "married"
		| "divorced"
		| "widowed"
		| "unspecified"
		| null;
	anniversary: Date | null;
	joinDate: Date | null;
	addressLine1: string | null;
	addressLine2: string | null;
	city: string | null;
	state: string | null;
	postalCode: string | null;
	createdAt: Date;
	membershipStatus: { id: string; name: string } | null;
	photoKey: string | null;
	userId: string | null;
	campus: { id: string; name: string };
	household: {
		id: string;
		name: string;
		members: Array<{
			id: string;
			firstName: string;
			nickname: string | null;
			lastName: string;
			role: HouseholdRoleValue | null;
		}>;
	} | null;
};

/**
 * List non-deleted people. Simple name/email search via case-insensitive
 * `contains` across firstName, lastName, email. No pagination yet — the
 * seeded directory is 8 rows; a real cursor-paginator lands when the
 * directory grows past the limit. See docs/06 § API conventions.
 */
const MISSING_WHERE: Record<MissingField, Prisma.PersonWhereInput> = {
	email: { OR: [{ email: null }, { email: "" }] },
	phone: { OR: [{ phone: null }, { phone: "" }] },
	address: { OR: [{ addressLine1: null }, { addressLine1: "" }] },
	birthdate: { birthdate: null },
	status: { membershipStatusId: null },
	household: { householdId: null },
};

export async function listPeople(
	user: AppUser,
	opts: {
		search?: string;
		/** Only people with this tag (ignored without tags.read). */
		tagId?: string;
		/** Only people with this membership status. */
		statusId?: string;
		/** Only people missing this piece of information. */
		missing?: MissingField;
		today?: Date;
	} = {},
): Promise<PersonListRow[]> {
	// No resource → only roles with directory access pass (members don't).
	requirePermission(user, "people.read");
	const q = opts.search?.trim();
	const extra: Prisma.PersonWhereInput[] = [];
	if (opts.tagId && can(user, "tags.read")) {
		extra.push({ tags: { some: { tagId: opts.tagId } } });
	}
	if (opts.statusId) extra.push({ membershipStatusId: opts.statusId });
	if (opts.missing) extra.push(MISSING_WHERE[opts.missing]);
	if (q) {
		extra.push({
			OR: [
				{ firstName: { contains: q, mode: "insensitive" } },
				{ lastName: { contains: q, mode: "insensitive" } },
				{ email: { contains: q, mode: "insensitive" } },
			],
		});
	}
	const { rows } = await queryPeopleRows(user, extra, {
		take: 100,
		today: opts.today,
	});
	return rows;
}

/**
 * Shared People-list query: applies the viewer's visibility (not deleted;
 * children only with people.read_minors) on top of `extra` conditions.
 * Callers must have checked their own permission first.
 */
export async function queryPeopleRows(
	user: AppUser,
	extra: Prisma.PersonWhereInput[],
	{ take, today = new Date() }: { take: number; today?: Date },
): Promise<{ rows: PersonListRow[]; total: number }> {
	const hideMinors = !can(user, "people.read_minors");
	const seeTags = can(user, "tags.read");
	const where: Prisma.PersonWhereInput = {
		deletedAt: null,
		AND: [...(hideMinors ? [notMinorWhere(today)] : []), ...extra],
	};
	const [rows, total] = await Promise.all([
		db.person.findMany({
			where,
			orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
			take,
			select: {
				id: true,
				firstName: true,
				nickname: true,
				lastName: true,
				email: true,
				phone: true,
				campus: { select: { id: true, name: true } },
				membershipStatus: { select: { id: true, name: true } },
				householdId: true,
				photoR2Key: true,
				tags: {
					// Viewers without tags.read get an always-empty match.
					where: seeTags ? { tag: { isActive: true } } : { tagId: "" },
					orderBy: { tag: { name: "asc" } },
					select: { tag: { select: { id: true, name: true } } },
				},
			},
		}),
		db.person.count({ where }),
	]);
	return {
		rows: rows.map(({ photoR2Key, tags, ...r }) => ({
			...r,
			photoKey: photoR2Key,
			tags: tags.map((t) => t.tag),
		})),
		total,
	};
}

/** Active membership statuses in display order (Visitor, Member, Serve Team). */
export async function listMembershipStatuses(
	user: AppUser,
): Promise<MembershipStatusOption[]> {
	requirePermission(user, "people.read");
	return db.membershipStatus.findMany({
		where: { isActive: true },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true },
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
			middleName: true,
			nickname: true,
			lastName: true,
			email: true,
			emailOptOutAt: true,
			phone: true,
			birthdate: true,
			gender: true,
			maritalStatus: true,
			anniversary: true,
			joinDate: true,
			addressLine1: true,
			addressLine2: true,
			city: true,
			state: true,
			postalCode: true,
			createdAt: true,
			membershipStatus: { select: { id: true, name: true } },
			photoR2Key: true,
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
							nickname: true,
							lastName: true,
							birthdate: true,
						},
						orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
					},
					memberships: { select: { personId: true, role: true } },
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
	const { photoR2Key, ...rest } = person;
	return {
		...rest,
		photoKey: photoR2Key,
		household: person.household
			? {
					id: person.household.id,
					name: person.household.name,
					// Hide children's names from viewers who can't see children.
					members: person.household.members
						.filter(
							(m) =>
								seesMinors || m.birthdate === null || m.birthdate <= cutoff,
						)
						.map(({ birthdate: _b, ...m }) => ({
							...m,
							role:
								person.household?.memberships.find((x) => x.personId === m.id)
									?.role ?? null,
						})),
				}
			: null,
	};
}
