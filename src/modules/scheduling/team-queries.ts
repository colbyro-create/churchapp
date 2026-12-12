// Reads for team leaders scheduling their own team in the members app
// (docs/07 § 63). Nobody 18 or under is ever named here.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { neededFor, openCount } from "@/modules/service-planning/plan-rules";
import { positionInType, teamIdsForType } from "./matrix";

/** Weeks a team leader can look ahead. */
export const LEAD_WEEK_CHOICES = [4, 8, 12] as const;

export type LedTeam = { id: string; name: string };

/** Active teams this person leads. */
export async function myLedTeams(user: AppUser): Promise<LedTeam[]> {
	if (!user.personId) return [];
	const rows = await db.teamLeader.findMany({
		where: { personId: user.personId, ministry: { isActive: true } },
		orderBy: { ministry: { name: "asc" } },
		select: { ministry: { select: { id: true, name: true } } },
	});
	return rows.map((r) => r.ministry);
}

async function requireLead(user: AppUser, teamId: string) {
	const team = await db.ministry.findFirst({
		where: { id: teamId, isActive: true },
		select: {
			id: true,
			name: true,
			leaders: { select: { personId: true } },
		},
	});
	requirePermission(user, "team.lead", {
		leaderPersonIds: team?.leaders.map((l) => l.personId) ?? [],
	});
	return team;
}

export type LeadCellPerson = {
	name: string;
	status: "unconfirmed" | "confirmed" | "declined";
};

export type LeadMatrix = {
	team: LedTeam;
	plans: { id: string; title: string; when: string; short: string }[];
	positions: { id: string; name: string }[];
	/** Key `${planId}:${positionId}`. */
	cells: Record<
		string,
		{ needed: number; open: number; people: LeadCellPerson[] }
	>;
};

const nameOf = (p: {
	firstName: string;
	nickname: string | null;
	lastName: string;
}) => `${p.nickname || p.firstName} ${p.lastName}`.trim();

/** The next `weeks` services that use this team, by position. */
export async function getLeadMatrix(
	user: AppUser,
	teamId: string,
	weeks: number,
	now = new Date(),
): Promise<LeadMatrix | null> {
	const team = await requireLead(user, teamId);
	if (!team) return null;
	const [positions, upcoming] = await Promise.all([
		db.teamPosition.findMany({
			where: { defaultMinistryId: teamId, isActive: true },
			orderBy: { name: "asc" },
			select: { id: true, name: true },
		}),
		db.servicePlan.findMany({
			where: {
				deletedAt: null,
				event: {
					deletedAt: null,
					startsAt: { gte: new Date(now.getTime() - 12 * 3600000) },
				},
			},
			orderBy: { event: { startsAt: "asc" } },
			take: weeks * 4,
			select: {
				id: true,
				title: true,
				serviceTypeId: true,
				event: {
					select: { startsAt: true, campus: { select: { timezone: true } } },
				},
			},
		}),
	]);
	const typeTeams = new Map<string | null, Set<string> | null>();
	const plans: typeof upcoming = [];
	for (const p of upcoming) {
		if (plans.length >= weeks) break;
		if (!typeTeams.has(p.serviceTypeId)) {
			typeTeams.set(p.serviceTypeId, await teamIdsForType(p.serviceTypeId));
		}
		if (positionInType(typeTeams.get(p.serviceTypeId) ?? null, teamId))
			plans.push(p);
	}
	const planIds = plans.map((p) => p.id);
	const positionIds = positions.map((p) => p.id);
	const [rows, needRows] = await Promise.all([
		db.servicePlanAssignment.findMany({
			where: {
				planId: { in: planIds },
				teamPositionId: { in: positionIds },
				person: { deletedAt: null },
			},
			orderBy: { createdAt: "asc" },
			select: {
				planId: true,
				teamPositionId: true,
				status: true,
				person: {
					select: {
						firstName: true,
						nickname: true,
						lastName: true,
						birthdate: true,
					},
				},
			},
		}),
		db.servicePlanNeed.findMany({
			where: { planId: { in: planIds }, teamPositionId: { in: positionIds } },
			select: { planId: true, teamPositionId: true, needed: true },
		}),
	]);
	const cells: LeadMatrix["cells"] = {};
	for (const plan of plans) {
		const needs = new Map(
			needRows
				.filter((n) => n.planId === plan.id)
				.map((n) => [n.teamPositionId, n.needed]),
		);
		for (const pos of positions) {
			const here = rows.filter(
				(r) => r.planId === plan.id && r.teamPositionId === pos.id,
			);
			const needed = neededFor(needs, pos.id);
			cells[`${plan.id}:${pos.id}`] = {
				needed,
				open: openCount(
					needed,
					here.map((r) => r.status),
				),
				people: here.map((r) => ({
					name: isProtectedMinor(r.person.birthdate, now)
						? "Youth volunteer"
						: nameOf(r.person),
					status: r.status,
				})),
			};
		}
	}
	return {
		team: { id: team.id, name: team.name },
		plans: plans.map((p) => ({
			id: p.id,
			title: p.title,
			when: formatInCampusTz(p.event.startsAt, p.event.campus.timezone, "long"),
			short: p.event.startsAt.toLocaleDateString("en-US", {
				timeZone: p.event.campus.timezone,
				month: "short",
				day: "numeric",
			}),
		})),
		positions,
		cells,
	};
}

/** Title and time of one service, for a team leader's schedule page. */
export async function getLeadPlanHeader(
	user: AppUser,
	teamId: string,
	planId: string,
) {
	const team = await requireLead(user, teamId);
	if (!team) return null;
	const plan = await db.servicePlan.findFirst({
		where: { id: planId, deletedAt: null, event: { deletedAt: null } },
		select: {
			id: true,
			title: true,
			event: {
				select: { startsAt: true, campus: { select: { timezone: true } } },
			},
		},
	});
	if (!plan) return null;
	return {
		team: { id: team.id, name: team.name },
		plan: {
			id: plan.id,
			title: plan.title,
			when: formatInCampusTz(
				plan.event.startsAt,
				plan.event.campus.timezone,
				"long",
			),
			past: plan.event.startsAt.getTime() < Date.now(),
		},
	};
}
