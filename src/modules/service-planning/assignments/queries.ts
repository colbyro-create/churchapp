// Assignment reads — member-centric "my upcoming assignments".
//
// This query is intentionally unguarded: it's scoped by the caller's own
// personId, so there's nothing to authorize. If the user has no linked
// Person (admin/planner accounts created directly), the result is an empty
// list and the UI shows the appropriate empty state.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";

export type MyAssignmentRow = {
	id: string;
	status: "unconfirmed" | "confirmed" | "declined";
	teamPosition: { id: string; name: string };
	plan: {
		id: string;
		title: string;
		event: {
			startsAt: Date;
			campus: { name: string; timezone: string };
		};
	};
};

/**
 * List the current user's upcoming assignments. Includes assignments that
 * start from one day ago onwards (so today's service still shows up after
 * midnight). Deleted plans and deleted events are filtered out.
 */
export async function listMyAssignments(
	user: AppUser,
): Promise<MyAssignmentRow[]> {
	if (!user.personId) return [];

	const since = new Date();
	since.setDate(since.getDate() - 1);

	return db.servicePlanAssignment.findMany({
		where: {
			personId: user.personId,
			plan: {
				deletedAt: null,
				event: {
					deletedAt: null,
					startsAt: { gte: since },
				},
			},
		},
		orderBy: [
			{ plan: { event: { startsAt: "asc" } } },
			{ teamPosition: { name: "asc" } },
		],
		select: {
			id: true,
			status: true,
			teamPosition: { select: { id: true, name: true } },
			plan: {
				select: {
					id: true,
					title: true,
					event: {
						select: {
							startsAt: true,
							campus: { select: { name: true, timezone: true } },
						},
					},
				},
			},
		},
	});
}
