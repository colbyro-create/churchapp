// People stats (docs/07 § 26). Permission `people.stats`. Children (18 and
// under) are counted only for viewers with people.read_minors.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { computePeopleStats, type PeopleStats } from "./compute";

export async function getPeopleStats(
	user: AppUser,
	{ today = new Date() } = {},
): Promise<PeopleStats & { includesChildren: boolean }> {
	requirePermission(user, "people.stats");
	const includeChildren = can(user, "people.read_minors");
	const [people, statuses] = await Promise.all([
		db.person.findMany({
			where: {
				deletedAt: null,
				...(includeChildren ? {} : notMinorWhere(today)),
			},
			select: {
				birthdate: true,
				gender: true,
				joinDate: true,
				createdAt: true,
				membershipStatus: { select: { name: true } },
				email: true,
				phone: true,
				addressLine1: true,
				householdId: true,
				userId: true,
			},
		}),
		db.membershipStatus.findMany({
			where: { isActive: true },
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { name: true },
		}),
	]);
	const stats = computePeopleStats(
		people.map((p) => ({
			...p,
			statusName: p.membershipStatus?.name ?? null,
			canSignIn: p.userId !== null,
		})),
		{ today, statusOrder: statuses.map((s) => s.name), includeChildren },
	);
	return { ...stats, includesChildren: includeChildren };
}
