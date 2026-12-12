// Who can be given workflow cards (docs/07 § 65): admins, staff, and
// leaders with People: Edit. Only admins and staff for children.

import "server-only";
import { db } from "@/lib/db";

/** People who can work cards (the assignee list). */
export async function workerIds(): Promise<{
	all: Set<string>;
	staff: Set<string>;
}> {
	const users = await db.user.findMany({
		where: {
			deletedAt: null,
			OR: [
				{ role: { in: ["admin", "staff"] } },
				{
					role: "leader",
					moduleGrants: {
						some: { module: "people", level: { in: ["edit", "manage"] } },
					},
				},
			],
		},
		select: { id: true, role: true },
	});
	return {
		all: new Set(users.map((u) => u.id)),
		staff: new Set(
			users
				.filter((u) => u.role === "admin" || u.role === "staff")
				.map((u) => u.id),
		),
	};
}
