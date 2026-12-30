// Assignment reads — member-centric "my upcoming assignments".
//
// This query is intentionally unguarded: it's scoped by the caller's own
// personId, so there's nothing to authorize. If the user has no linked
// Person (admin/planner accounts created directly), the result is an empty
// list and the UI shows the appropriate empty state.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { visibleTeammates } from "@/modules/scheduling/rules";
import { visibleTeamIds } from "@/modules/scheduling/team-rules";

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
	/** Their team lets them pick a replacement when they can't serve (docs/07 § 48). */
	findReplacement: boolean;
	/** Adults serving with them that day: first names + positions (docs/07 § 47). */
	teammates: { firstName: string; positionName: string }[];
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

	const rows = await db.servicePlanAssignment.findMany({
		where: {
			personId: user.personId,
			// Not shown until a scheduler sends it (docs/07 § 146).
			notifiedAt: { not: null },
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
			teamPosition: {
				select: {
					id: true,
					name: true,
					defaultMinistry: { select: { declineMode: true, isActive: true } },
				},
			},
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
					assignments: {
						where: { person: { deletedAt: null } },
						select: {
							personId: true,
							status: true,
							teamPosition: {
								select: {
									name: true,
									defaultMinistryId: true,
									defaultMinistry: { select: { viewerAccess: true } },
								},
							},
							person: {
								select: { firstName: true, nickname: true, birthdate: true },
							},
						},
					},
				},
			},
		},
	});
	const today = new Date();
	const me = user.personId;
	return rows.map(
		({
			plan: { assignments, ...plan },
			teamPosition: { defaultMinistry, ...teamPosition },
			...a
		}) => {
			// A team set to "only their own team" shows just that team (docs/07 § 63).
			const teams = visibleTeamIds(
				assignments
					.filter((t) => t.personId === me && t.status !== "declined")
					.map((t) => ({
						id: t.teamPosition.defaultMinistryId,
						viewerAccess:
							t.teamPosition.defaultMinistry?.viewerAccess ?? "full_plan",
					})),
			);
			const seen = teams
				? assignments.filter(
						(t) =>
							t.teamPosition.defaultMinistryId !== null &&
							teams.has(t.teamPosition.defaultMinistryId),
					)
				: assignments;
			return {
				...a,
				teamPosition,
				plan,
				findReplacement:
					defaultMinistry?.isActive === true &&
					defaultMinistry.declineMode === "replacement",
				teammates: visibleTeammates(
					seen.map((t) => ({
						personId: t.personId,
						firstName: t.person.firstName,
						nickname: t.person.nickname,
						birthdate: t.person.birthdate,
						positionName: t.teamPosition.name,
						status: t.status,
					})),
					me,
					today,
				),
			};
		},
	);
}
