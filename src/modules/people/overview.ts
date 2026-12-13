// People overview (docs/07 § 75): the People home page. Permission
// people.read; the charts need people.stats, duplicates need people.merge.
// Children (18 and under) only for viewers with people.read_minors.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { listDuplicatePairs } from "@/modules/people-merge/queries";
import { getPeopleStats } from "@/modules/stats/queries";
import { listMyTasks } from "@/modules/workflows/queries";
import { displayName } from "./display";

export async function getPeopleOverview(user: AppUser, now = new Date()) {
	requirePermission(user, "people.read");
	const hideMinors = !can(user, "people.read_minors");
	const [stats, recent, tasks, dupes] = await Promise.all([
		can(user, "people.stats") ? getPeopleStats(user, { today: now }) : null,
		db.person.findMany({
			where: { deletedAt: null, ...(hideMinors ? notMinorWhere(now) : {}) },
			orderBy: { createdAt: "desc" },
			take: 6,
			select: {
				id: true,
				firstName: true,
				nickname: true,
				lastName: true,
				createdAt: true,
			},
		}),
		can(user, "workflow.work") ? listMyTasks(user, now) : null,
		can(user, "people.merge") ? listDuplicatePairs(user, { today: now }) : null,
	]);
	return {
		stats,
		recent: recent.map((p) => ({
			id: p.id,
			name: displayName(p),
			createdAt: p.createdAt,
		})),
		tasks: tasks ? tasks.mine.slice(0, 6) : null,
		taskCount: tasks?.mine.length ?? 0,
		duplicates: dupes
			? dupes.slice(0, 6).map((d) => ({ a: d.a, b: d.b }))
			: null,
		duplicateCount: dupes?.length ?? 0,
	};
}
