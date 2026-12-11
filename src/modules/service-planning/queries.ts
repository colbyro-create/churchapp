// Service-planning reads.
//
// Permission scoping (see docs/04 § permission matrix):
//   • serviceplan.read for admin/planner is unconditional — `listServicePlans`
//     uses the unscoped call and will ForbiddenError for members (members
//     reach plans via "my assignments", a Phase 6 entry point).
//   • serviceplan.read for member is resource-scoped via `isAssignedToPlan` —
//     `getServicePlan` loads the plan first to build the resource shape, then
//     calls `requirePermission(user, "serviceplan.read", resource)`.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export type ServicePlanRow = {
	id: string;
	title: string;
	status: "draft" | "scheduled" | "completed";
	event: {
		id: string;
		name: string;
		location: string | null;
		startsAt: Date;
		endsAt: Date | null;
		campus: { id: string; name: string; timezone: string };
	};
	assignmentCount: number;
	itemCount: number;
};

export type PlanItemRow = {
	id: string;
	orderIndex: number;
	itemType:
		| "song"
		| "scripture"
		| "segment"
		| "note"
		| "announcement"
		| "header"
		| "media";
	title: string;
	notes: string | null;
	durationSeconds: number | null;
	refScripture: string | null;
	refSongId: string | null;
};

export type PlanAssignmentRow = {
	id: string;
	status: "unconfirmed" | "confirmed" | "declined";
	notes: string | null;
	respondedAt: Date | null;
	teamPosition: { id: string; name: string };
	person: { id: string; firstName: string; lastName: string };
};

export type TeamPositionRow = {
	id: string;
	name: string;
	slug: string;
};

export type ServicePlanDetail = ServicePlanRow & {
	notes: string | null;
	createdAt: Date;
	updatedAt: Date;
	items: PlanItemRow[];
	assignments: PlanAssignmentRow[];
};

/** Plans visible to the planner-home list. Throws Forbidden for members. */
export async function listServicePlans(
	user: AppUser,
	opts: { upcomingOnly?: boolean; campusId?: string } = {},
): Promise<ServicePlanRow[]> {
	requirePermission(user, "serviceplan.read");

	const since = new Date();
	since.setDate(since.getDate() - 7); // "upcoming-ish" = last 7 days onward

	const plans = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			event: {
				deletedAt: null,
				...(opts.campusId ? { campusId: opts.campusId } : {}),
				...(opts.upcomingOnly !== false ? { startsAt: { gte: since } } : {}),
			},
		},
		orderBy: { event: { startsAt: "asc" } },
		take: 100,
		select: {
			id: true,
			title: true,
			status: true,
			event: {
				select: {
					id: true,
					name: true,
					location: true,
					startsAt: true,
					endsAt: true,
					campus: {
						select: { id: true, name: true, timezone: true },
					},
				},
			},
			_count: {
				select: { items: true, assignments: true },
			},
		},
	});

	return plans.map((p) => ({
		id: p.id,
		title: p.title,
		status: p.status,
		event: p.event,
		assignmentCount: p._count.assignments,
		itemCount: p._count.items,
	}));
}

/**
 * Fetch a single plan. Handles resource-scoped read for members by building
 * the { id, assignedPersonIds } resource and calling requirePermission with
 * it. Admin/planner pass unconditionally regardless of the resource.
 */
export async function getServicePlan(
	user: AppUser,
	id: string,
): Promise<ServicePlanDetail | null> {
	const plan = await db.servicePlan.findFirst({
		where: { id, deletedAt: null, event: { deletedAt: null } },
		select: {
			id: true,
			title: true,
			notes: true,
			status: true,
			createdAt: true,
			updatedAt: true,
			event: {
				select: {
					id: true,
					name: true,
					location: true,
					startsAt: true,
					endsAt: true,
					campus: {
						select: { id: true, name: true, timezone: true },
					},
				},
			},
			assignments: {
				orderBy: { teamPosition: { name: "asc" } },
				select: {
					id: true,
					status: true,
					notes: true,
					respondedAt: true,
					teamPosition: { select: { id: true, name: true } },
					person: {
						select: { id: true, firstName: true, lastName: true },
					},
				},
			},
			items: {
				orderBy: { orderIndex: "asc" },
				select: {
					id: true,
					orderIndex: true,
					itemType: true,
					title: true,
					notes: true,
					durationSeconds: true,
					refScripture: true,
					refSongId: true,
				},
			},
			_count: { select: { items: true, assignments: true } },
		},
	});
	if (!plan) return null;

	requirePermission(user, "serviceplan.read", {
		id: plan.id,
		assignedPersonIds: plan.assignments.map((a) => a.person.id),
	});

	return {
		id: plan.id,
		title: plan.title,
		notes: plan.notes,
		status: plan.status,
		createdAt: plan.createdAt,
		updatedAt: plan.updatedAt,
		event: plan.event,
		items: plan.items,
		assignments: plan.assignments,
		assignmentCount: plan._count.assignments,
		itemCount: plan._count.items,
	};
}

/**
 * All active TeamPositions, sorted by name. Used by the Assign form on
 * /services/[id]. Reading the roster is not security-sensitive (any authed
 * user can see what positions exist), so this query is unguarded.
 */
export async function listActiveTeamPositions(
	_user: AppUser,
): Promise<TeamPositionRow[]> {
	return db.teamPosition.findMany({
		where: { isActive: true },
		orderBy: { name: "asc" },
		select: { id: true, name: true, slug: true },
	});
}
