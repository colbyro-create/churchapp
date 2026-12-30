// Congregation app reads (docs/07 § 33). Members see only themselves and
// their own household — no directory. Events are the ones on public
// calendars (same rule as the public page), so nothing internal shows.

import { countFamilyRequestsForMe } from "@/modules/households/family-find";
import { countMyUnopenedMessages } from "@/modules/messages/queries";
import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import {
	ADULT_HOUSEHOLD_ROLES,
	type HouseholdRoleValue,
} from "@/modules/households/schema";
import { yearsSince } from "@/modules/people/display";
import { photoUrl } from "@/modules/people/photo-url";

export type FamilyMember = {
	id: string;
	firstName: string;
	nickname: string | null;
	lastName: string;
	role: HouseholdRoleValue | null;
	isMe: boolean;
	isChild: boolean;
	/** Age in years, when a birthday is on file. */
	age: number | null;
	email: string | null;
	phone: string | null;
	photo: string | null;
	/** Where "Edit" goes, when this viewer may edit them here. */
	editHref: string | null;
};

export type MyFamily = {
	household: { id: string; name: string } | null;
	members: FamilyMember[];
	/** Household grown-ups can add a child. */
	canAddChild: boolean;
};

const ROLE_ORDER: Record<string, number> = {
	head: 0,
	spouse: 1,
	adult: 2,
	child: 3,
	other: 4,
};

/**
 * The viewer and their household. Every member is checked with
 * `people.read`; editing follows the same rules as the leader app
 * (own profile via `people.update`, children via `household.family_edit`).
 */
export async function getMyFamily(
	user: AppUser,
	{ today = new Date() }: { today?: Date } = {},
): Promise<MyFamily | null> {
	if (!user.personId) return null;
	const me = await db.person.findFirst({
		where: { id: user.personId, deletedAt: null },
		select: {
			id: true,
			householdId: true,
			birthdate: true,
			household: {
				select: { id: true, name: true, deletedAt: true },
			},
		},
	});
	if (!me) return null;
	const household =
		me.household && !me.household.deletedAt ? me.household : null;

	const people = await db.person.findMany({
		where: household
			? { householdId: household.id, deletedAt: null }
			: { id: me.id, deletedAt: null },
		select: {
			id: true,
			firstName: true,
			nickname: true,
			lastName: true,
			birthdate: true,
			email: true,
			phone: true,
			photoR2Key: true,
			userId: true,
		},
	});
	const roles = household
		? new Map(
				(
					await db.householdMember.findMany({
						where: { householdId: household.id },
						select: { personId: true, role: true },
					})
				).map((m) => [m.personId, m.role]),
			)
		: new Map<string, HouseholdRoleValue>();
	const householdPersonIds = people.map((p) => p.id);
	const adultPersonIds = people
		.filter((p) => {
			const r = roles.get(p.id);
			return r !== undefined && ADULT_HOUSEHOLD_ROLES.includes(r);
		})
		.map((p) => p.id);
	const familyEdit =
		household !== null &&
		can(user, "household.family_edit", {
			householdId: household.id,
			adultPersonIds,
		});
	const cutoff = minorBirthdateCutoff(today);

	const members: FamilyMember[] = [];
	for (const p of people) {
		requirePermission(user, "people.read", { id: p.id, householdPersonIds });
		const role = roles.get(p.id) ?? null;
		const isMe = p.id === user.personId;
		const isChild =
			role === "child" || (p.birthdate !== null && p.birthdate > cutoff);
		const canEditSelf =
			isMe && can(user, "people.update", { id: p.id, userId: p.userId });
		members.push({
			id: p.id,
			firstName: p.firstName,
			nickname: p.nickname,
			lastName: p.lastName,
			role,
			isMe,
			isChild,
			age: p.birthdate ? yearsSince(p.birthdate, today) : null,
			email: p.email,
			phone: p.phone,
			photo: await photoUrl(p.photoR2Key),
			editHref: canEditSelf
				? "/my/profile/edit"
				: !isMe && role === "child" && familyEdit
					? `/my/family/${p.id}/edit`
					: null,
		});
	}
	members.sort(
		(a, b) =>
			Number(b.isMe) - Number(a.isMe) ||
			(ROLE_ORDER[a.role ?? "other"] ?? 9) -
				(ROLE_ORDER[b.role ?? "other"] ?? 9) ||
			a.firstName.localeCompare(b.firstName),
	);
	return {
		household: household ? { id: household.id, name: household.name } : null,
		members,
		// No household yet: an adult can still add a child or invite a
		// spouse — a household is made for them then (docs/07 § 119).
		canAddChild:
			familyEdit ||
			(household === null &&
				can(user, "household.start") &&
				!(me.birthdate !== null && me.birthdate > cutoff)),
	};
}

/**
 * How many things are waiting on you — the bell's number in the members
 * app header (docs/07 § 49): serving requests you haven't answered yet.
 */
export async function countMyAlerts(user: AppUser): Promise<number> {
	// Church messages not opened yet (docs/07 § 115).
	const messages = await countMyUnopenedMessages(user);
	if (!user.personId) return messages;
	const serving = await db.servicePlanAssignment.count({
		where: {
			personId: user.personId,
			status: "unconfirmed",
			notifiedAt: { not: null },
			plan: {
				deletedAt: null,
				event: { deletedAt: null, startsAt: { gte: new Date() } },
			},
		},
	});
	const family = await countFamilyRequestsForMe(user);
	return serving + messages + family;
}

/**
 * Serve teams the signed-in person is on (or leads), for their own profile
 * (docs/07 § 100). Own record only, so no extra permission is needed.
 */
export async function listMyTeams(
	user: AppUser,
): Promise<{ id: string; name: string; leads: boolean }[]> {
	if (!user.personId) return [];
	const [onRoster, leading] = await Promise.all([
		db.positionVolunteer.findMany({
			where: {
				personId: user.personId,
				teamPosition: { isActive: true, defaultMinistry: { isActive: true } },
			},
			select: {
				teamPosition: {
					select: { defaultMinistry: { select: { id: true, name: true } } },
				},
			},
		}),
		db.teamLeader.findMany({
			where: { personId: user.personId, ministry: { isActive: true } },
			select: { ministry: { select: { id: true, name: true } } },
		}),
	]);
	const teams = new Map<string, { id: string; name: string; leads: boolean }>();
	for (const r of onRoster) {
		const m = r.teamPosition.defaultMinistry;
		if (m) teams.set(m.id, { id: m.id, name: m.name, leads: false });
	}
	for (const l of leading) {
		teams.set(l.ministry.id, { ...l.ministry, leads: true });
	}
	return [...teams.values()].sort((a, b) => a.name.localeCompare(b.name));
}
