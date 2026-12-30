// Reads for team leaders scheduling their own team in the members app
// (docs/07 § 63). Nobody 18 or under is ever named here.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { neededFor, openCount } from "@/modules/service-planning/plan-rules";
import { positionInType, teamIdsForType } from "./matrix";

/** Weeks a team leader can look ahead. */
export const LEAD_WEEK_CHOICES = [4, 8, 12] as const;

export type LedTeam = {
	id: string;
	name: string;
	icon: string | null;
	color: string | null;
	iconImageKey: string | null;
};

const ledTeamSelect = {
	id: true,
	name: true,
	icon: true,
	color: true,
	iconImageKey: true,
} as const;

/** Active teams this person leads. */
export async function myLedTeams(user: AppUser): Promise<LedTeam[]> {
	if (!user.personId) return [];
	// Hand-set "none" / "team member" takes leader rights away (§ 96).
	if (user.servicesAccess === "none" || user.servicesAccess === "member") {
		return [];
	}
	const rows = await db.teamLeader.findMany({
		where: { personId: user.personId, ministry: { isActive: true } },
		orderBy: { ministry: { name: "asc" } },
		select: { ministry: { select: ledTeamSelect } },
	});
	return rows.map((r) => r.ministry);
}

/**
 * Teams the Leaders tile opens (docs/07 § 88): every active team for
 * those who lead any team (admin, staff, Services editors), otherwise the
 * teams this person leads. Empty = the tile stays locked.
 */
export async function leaderTeams(user: AppUser): Promise<LedTeam[]> {
	if (!can(user, "team.lead")) return myLedTeams(user);
	return db.ministry.findMany({
		where: { isActive: true },
		orderBy: { name: "asc" },
		select: ledTeamSelect,
	});
}

async function requireLead(user: AppUser, teamId: string) {
	const team = await db.ministry.findFirst({
		where: { id: teamId, isActive: true },
		select: {
			...ledTeamSelect,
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
	assignmentId: string;
	/** False until the mail button sends it (docs/07 § 146). */
	notified: boolean;
	/** Last Nudge / reminder (docs/07 § 156). */
	nudgedAt: Date | null;
};

export type LeadMatrix = {
	team: LedTeam;
	plans: {
		id: string;
		title: string;
		when: string;
		short: string;
		/** "Sunday, Dec 20". */
		day: string;
	}[];
	positions: { id: string; name: string }[];
	/** Key `${planId}:${positionId}`. */
	cells: Record<
		string,
		{
			needed: number;
			open: number;
			people: LeadCellPerson[];
			/** Who's already in this box (to leave them out of the pick list). */
			personIds: string[];
		}
	>;
	/**
	 * Adults on each position's roster, for the grid's tap-a-name list
	 * (docs/07 § 152). Children are never offered to leaders.
	 */
	roster: Record<string, { id: string; name: string }[]>;
	/** Key planId → person ids who blocked out that day or serve elsewhere. */
	away: Record<string, string[]>;
	busy: Record<string, string[]>;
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
				id: true,
				notifiedAt: true,
				nudgedAt: true,
				planId: true,
				teamPositionId: true,
				status: true,
				personId: true,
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
	// Roster + days away, for tapping a name in the grid (docs/07 § 152).
	const [vols, sameDay] = await Promise.all([
		db.positionVolunteer.findMany({
			where: {
				teamPositionId: { in: positionIds },
				person: { deletedAt: null },
			},
			select: {
				teamPositionId: true,
				person: {
					select: {
						id: true,
						firstName: true,
						nickname: true,
						lastName: true,
						birthdate: true,
					},
				},
			},
		}),
		db.servicePlanAssignment.findMany({
			where: { planId: { in: planIds }, status: { not: "declined" } },
			select: { planId: true, personId: true },
		}),
	]);
	const roster: LeadMatrix["roster"] = {};
	for (const pos of positions) roster[pos.id] = [];
	for (const v of vols) {
		if (isProtectedMinor(v.person.birthdate, now)) continue;
		roster[v.teamPositionId]?.push({ id: v.person.id, name: nameOf(v.person) });
	}
	for (const list of Object.values(roster))
		list.sort((a, b) => a.name.localeCompare(b.name));
	const rosterIds = [...new Set(vols.map((v) => v.person.id))];
	const dayOf = (p: (typeof plans)[number]) =>
		p.event.startsAt.toLocaleDateString("en-CA", {
			timeZone: p.event.campus.timezone,
		});
	const days = plans.map(dayOf).sort();
	const blocks = days.length
		? await db.blockout.findMany({
				where: {
					personId: { in: rosterIds },
					startsOn: { lte: new Date(`${days[days.length - 1]}T00:00:00Z`) },
					endsOn: { gte: new Date(`${days[0]}T00:00:00Z`) },
				},
				select: { personId: true, startsOn: true, endsOn: true },
			})
		: [];
	const away: LeadMatrix["away"] = {};
	const busy: LeadMatrix["busy"] = {};
	for (const plan of plans) {
		const d = new Date(`${dayOf(plan)}T00:00:00Z`);
		away[plan.id] = blocks
			.filter((b) => b.startsOn <= d && d <= b.endsOn)
			.map((b) => b.personId);
		busy[plan.id] = sameDay
			.filter((a) => a.planId === plan.id)
			.map((a) => a.personId);
	}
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
					assignmentId: r.id,
					notified: r.notifiedAt !== null,
					nudgedAt: r.nudgedAt,
				})),
				personIds: here.map((r) => r.personId),
			};
		}
	}
	return {
		team: {
			id: team.id,
			name: team.name,
			icon: team.icon,
			color: team.color,
			iconImageKey: team.iconImageKey,
		},
		plans: plans.map((p) => ({
			id: p.id,
			title: p.title,
			when: formatInCampusTz(p.event.startsAt, p.event.campus.timezone, "long"),
			short: p.event.startsAt.toLocaleDateString("en-US", {
				timeZone: p.event.campus.timezone,
				month: "short",
				day: "numeric",
			}),
			day: p.event.startsAt.toLocaleDateString("en-US", {
				timeZone: p.event.campus.timezone,
				weekday: "long",
				month: "short",
				day: "numeric",
			}),
		})),
		positions,
		cells,
		roster,
		away,
		busy,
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

export type LeadTeamManage = {
	team: LedTeam;
	positions: { id: string; name: string }[];
	/** Waiting to join (adults only; children go to staff). */
	requests: {
		id: string;
		personName: string;
		positionName: string;
		note: string | null;
		createdAt: Date;
	}[];
	/** Requests from young people the leader can't see (staff decide). */
	youthRequests: number;
	roster: {
		personId: string;
		name: string;
		/** 18 and under: shown, not named, and only staff change them. */
		youth: boolean;
		positions: { id: string; name: string }[];
	}[];
	/** Name search results (adults with a record), when asked. */
	found: { id: string; name: string }[];
	/** Team leaders (always adults), for the "Leaders" group. */
	leaders: { personId: string; name: string }[];
	/** Everyone, grouped by position like the leader app (docs/07 § 149). */
	byPosition: {
		id: string;
		name: string;
		people: { personId: string; name: string; youth: boolean }[];
	}[];
};

/** Minimum letters before a leader's name search runs. */
export const LEAD_SEARCH_MIN = 2;

/** A team leader's Team view in the members app (docs/07 § 88). */
export async function getLeadTeam(
	user: AppUser,
	teamId: string,
	search = "",
	now = new Date(),
): Promise<LeadTeamManage | null> {
	const team = await requireLead(user, teamId);
	if (!team) return null;
	const seeMinors = can(user, "people.read_minors");
	const q = search.trim().slice(0, 60);
	const [positions, requests, found, leaderRows] = await Promise.all([
		db.teamPosition.findMany({
			where: { defaultMinistryId: teamId, isActive: true },
			orderBy: { name: "asc" },
			select: {
				id: true,
				name: true,
				volunteers: {
					where: { person: { deletedAt: null } },
					select: {
						person: {
							select: {
								id: true,
								firstName: true,
								nickname: true,
								lastName: true,
								birthdate: true,
							},
						},
					},
				},
			},
		}),
		db.serveRequest.findMany({
			where: {
				status: "pending",
				ministryId: teamId,
				person: { deletedAt: null },
			},
			orderBy: { createdAt: "asc" },
			take: 100,
			select: {
				id: true,
				note: true,
				createdAt: true,
				teamPosition: { select: { name: true } },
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
		q.length >= LEAD_SEARCH_MIN
			? db.person.findMany({
					where: {
						deletedAt: null,
						mergedIntoId: null,
						AND: q
							.split(/\s+/)
							.filter(Boolean)
							.slice(0, 3)
							.map((w) => ({
								OR: [
									{ firstName: { contains: w, mode: "insensitive" as const } },
									{ nickname: { contains: w, mode: "insensitive" as const } },
									{ lastName: { contains: w, mode: "insensitive" as const } },
								],
							})),
					},
					orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
					take: 20,
					select: {
						id: true,
						firstName: true,
						nickname: true,
						lastName: true,
						birthdate: true,
					},
				})
			: Promise.resolve([]),
		db.teamLeader.findMany({
			where: { ministryId: teamId, person: { deletedAt: null } },
			select: {
				person: {
					select: { id: true, firstName: true, nickname: true, lastName: true },
				},
			},
		}),
	]);
	const roster = new Map<string, LeadTeamManage["roster"][number]>();
	for (const pos of positions) {
		for (const { person } of pos.volunteers) {
			const youth = isProtectedMinor(person.birthdate, now);
			const row = roster.get(person.id) ?? {
				personId: person.id,
				name: youth && !seeMinors ? "Youth volunteer" : nameOf(person),
				youth,
				positions: [],
			};
			row.positions.push({ id: pos.id, name: pos.name });
			roster.set(person.id, row);
		}
	}
	const adultsOnly = requests.filter(
		(r) => !isProtectedMinor(r.person.birthdate, now),
	);
	return {
		team: {
			id: team.id,
			name: team.name,
			icon: team.icon,
			color: team.color,
			iconImageKey: team.iconImageKey,
		},
		positions: positions.map((p) => ({ id: p.id, name: p.name })),
		requests: adultsOnly.map((r) => ({
			id: r.id,
			personName: nameOf(r.person),
			positionName: r.teamPosition.name,
			note: r.note,
			createdAt: r.createdAt,
		})),
		youthRequests: requests.length - adultsOnly.length,
		roster: [...roster.values()].sort(
			(a, b) =>
				Number(a.youth) - Number(b.youth) || a.name.localeCompare(b.name),
		),
		found: found
			.filter((p) => !isProtectedMinor(p.birthdate, now))
			.slice(0, 8)
			.map((p) => ({ id: p.id, name: nameOf(p) })),
		leaders: leaderRows
			.map((l) => ({ personId: l.person.id, name: nameOf(l.person) }))
			.sort((a, b) => a.name.localeCompare(b.name)),
		byPosition: positions.map((pos) => ({
			id: pos.id,
			name: pos.name,
			people: pos.volunteers
				.map(({ person }) => {
					const youth = isProtectedMinor(person.birthdate, now);
					return {
						personId: person.id,
						name: youth && !seeMinors ? "Youth volunteer" : nameOf(person),
						youth,
					};
				})
				.sort(
					(a, b) =>
						Number(a.youth) - Number(b.youth) || a.name.localeCompare(b.name),
				),
		})),
	};
}
