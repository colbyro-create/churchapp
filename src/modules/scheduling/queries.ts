// Reads for teams, scheduling and blockouts (docs/07 § 47).
// Schedulers (serviceplan.assign) see adults' names to schedule them, even
// without People access; children only with people.read_minors.

import "server-only";
import type { Prisma } from "@prisma/client";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { addDays } from "@/modules/groups/events-rules";
import { churchTodayKey } from "@/modules/groups/queries";
import { neededFor, openCount } from "@/modules/service-planning/plan-rules";
import { positionInType, teamIdsForType } from "./matrix";
import {
	blockedOn,
	blockoutDayChoices,
	type CandidateFacts,
	type DeclineMode,
	dayBlocked,
	optionLabel,
	RECENT_DAYS,
	scheduleWarnings,
} from "./rules";
import type { ReplyTo, ViewerAccess } from "./team-rules";

type Viewer = AppUser;

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const nameOf = (p: {
	firstName: string;
	nickname: string | null;
	lastName: string;
}) => `${p.nickname || p.firstName} ${p.lastName}`.trim();

/** People a scheduler may pick: not deleted; children only with read_minors. */
function pickableWhere(user: Viewer) {
	return {
		deletedAt: null,
		...(can(user, "people.read_minors") ? {} : notMinorWhere(new Date())),
	};
}

function requireTeamsAccess(user: Viewer) {
	if (
		!can(user, "team.manage") &&
		!can(user, "serviceplan.assign") &&
		(user.ledTeamIds?.length ?? 0) === 0
	) {
		throw new ForbiddenError("serviceplan.assign");
	}
}

/** Team leaders without scheduler rights see only the teams they lead. */
function teamScope(user: Viewer): string[] | null {
	if (can(user, "team.manage") || can(user, "serviceplan.assign")) return null;
	return user.ledTeamIds ?? [];
}

// ─── Teams ─────────────────────────────────────────────────────────────────

export type TeamListRow = {
	id: string;
	name: string;
	isActive: boolean;
	positions: { id: string; name: string; volunteerCount: number }[];
	/** Team leaders (adults, not deleted). */
	leaderCount: number;
	/** Different people on any active position (that the viewer may see). */
	memberCount: number;
	/** Latest service anyone on this team was scheduled for, or null. */
	lastScheduledAt: Date | null;
	createdAt: Date;
	/** Team look (docs/07 § 88) for the team cards. */
	icon: string | null;
	color: string | null;
	iconImageKey: string | null;
	/** First few leaders' initials, for the card. */
	leaderInitials: string[];
};

export async function listTeams(user: Viewer): Promise<TeamListRow[]> {
	requireTeamsAccess(user);
	const visible = pickableWhere(user);
	const scope = teamScope(user);
	const [teams, last] = await Promise.all([
		db.ministry.findMany({
			// Team leaders see only the teams they lead (docs/07 § 95).
			...(scope ? { where: { id: { in: scope } } } : {}),
			orderBy: { name: "asc" },
			select: {
				id: true,
				name: true,
				isActive: true,
				createdAt: true,
				icon: true,
				color: true,
				iconImageKey: true,
				_count: {
					select: { leaders: { where: { person: { deletedAt: null } } } },
				},
				leaders: {
					where: { person: { deletedAt: null } },
					orderBy: { createdAt: "asc" },
					take: 3,
					select: {
						person: {
							select: { firstName: true, nickname: true, lastName: true },
						},
					},
				},
				teamPositions: {
					where: { isActive: true },
					orderBy: { name: "asc" },
					select: {
						id: true,
						name: true,
						volunteers: {
							where: { person: visible },
							select: { personId: true },
						},
					},
				},
			},
		}),
		db.$queryRaw<{ ministry_id: string; last: Date }[]>`
			SELECT tp.default_ministry_id AS ministry_id, MAX(e.starts_at) AS last
			FROM service_plan_assignments a
			JOIN team_positions tp ON tp.id = a.team_position_id
			JOIN service_plans sp ON sp.id = a.plan_id
			JOIN events e ON e.id = sp.event_id
			WHERE sp.deleted_at IS NULL AND e.deleted_at IS NULL
				AND tp.default_ministry_id IS NOT NULL
			GROUP BY tp.default_ministry_id`,
	]);
	const lastBy = new Map(last.map((r) => [r.ministry_id, r.last]));
	return teams.map((t) => ({
		id: t.id,
		name: t.name,
		isActive: t.isActive,
		positions: t.teamPositions.map((p) => ({
			id: p.id,
			name: p.name,
			volunteerCount: p.volunteers.length,
		})),
		leaderCount: t._count.leaders,
		memberCount: new Set(
			t.teamPositions.flatMap((p) => p.volunteers.map((v) => v.personId)),
		).size,
		lastScheduledAt: lastBy.get(t.id) ?? null,
		createdAt: t.createdAt,
		icon: t.icon,
		color: t.color,
		iconImageKey: t.iconImageKey,
		leaderInitials: t.leaders.map(({ person: p }) =>
			`${(p.nickname || p.firstName).charAt(0)}${p.lastName.charAt(0)}`.toUpperCase(),
		),
	}));
}

export type TeamDetail = {
	id: string;
	name: string;
	isActive: boolean;
	declineMode: DeclineMode;
	signupsOn: boolean;
	acceptsRequests: boolean;
	/** Listed in the members app (docs/07 § 107). */
	showInApp: boolean;
	/** Leaders of this team may edit the order of service (docs/07 § 95). */
	editsPlans: boolean;
	/** Team look (docs/07 § 88). */
	description: string | null;
	icon: string | null;
	color: string | null;
	iconImageKey: string | null;
	/** Team options (docs/07 § 63). */
	autoConfirm: boolean;
	replyTo: ReplyTo;
	notifyOnAccept: boolean;
	gapAlertDays: number | null;
	viewerAccess: ViewerAccess;
	/** Team leaders (adults). Add more with searchPeopleForTeam. */
	leaders: TeamPerson[];
	positions: {
		id: string;
		name: string;
		isActive: boolean;
		volunteers: TeamPerson[];
	}[];
	/** Everyone on the team once, with how often they want to serve. */
	members: (TeamPerson & {
		maxPerMonth: number | null;
		/** Active positions they're on, by name. */
		positions: { id: string; name: string }[];
	})[];
	/** Service types that use this team (none ticked on a type = every team). */
	serviceTypes: { id: string; name: string }[];
};

/** One person in the team tables: shown name, first/last for sorting, photo. */
export type TeamPerson = {
	id: string;
	name: string;
	firstName: string;
	lastName: string;
	photoKey: string | null;
};

const teamPersonSelect = {
	id: true,
	firstName: true,
	nickname: true,
	lastName: true,
	photoR2Key: true,
} as const;

const teamPerson = (p: {
	id: string;
	firstName: string;
	nickname: string | null;
	lastName: string;
	photoR2Key: string | null;
}): TeamPerson => ({
	id: p.id,
	name: nameOf(p),
	firstName: p.nickname || p.firstName,
	lastName: p.lastName,
	photoKey: p.photoR2Key,
});

const byFirstName = (a: TeamPerson, b: TeamPerson) =>
	a.firstName.localeCompare(b.firstName) ||
	a.lastName.localeCompare(b.lastName);

export async function getTeam(
	user: Viewer,
	id: string,
): Promise<TeamDetail | null> {
	requireTeamsAccess(user);
	const scope = teamScope(user);
	// Team leaders open only the teams they lead (docs/07 § 95).
	if (scope && !scope.includes(id)) return null;
	const visible = pickableWhere(user);
	const [team, types] = await Promise.all([
		db.ministry.findUnique({
			where: { id },
			select: {
				id: true,
				name: true,
				isActive: true,
				declineMode: true,
				signupsOn: true,
				acceptsRequests: true,
				showInApp: true,
				editsPlans: true,
				description: true,
				icon: true,
				color: true,
				iconImageKey: true,
				autoConfirm: true,
				replyTo: true,
				notifyOnAccept: true,
				gapAlertDays: true,
				viewerAccess: true,
				leaders: {
					where: { person: { deletedAt: null } },
					select: { person: { select: teamPersonSelect } },
				},
				teamPositions: {
					orderBy: [{ isActive: "desc" }, { name: "asc" }],
					select: {
						id: true,
						name: true,
						isActive: true,
						volunteers: {
							where: { person: visible },
							select: {
								person: {
									select: {
										...teamPersonSelect,
										servingPreference: { select: { maxPerMonth: true } },
									},
								},
							},
						},
					},
				},
			},
		}),
		db.serviceType.findMany({
			where: {
				isActive: true,
				OR: [{ teams: { none: {} } }, { teams: { some: { ministryId: id } } }],
			},
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true },
		}),
	]);
	if (!team) return null;
	const leaders = team.leaders
		.map((l) => teamPerson(l.person))
		.sort(byFirstName);
	return {
		id: team.id,
		name: team.name,
		isActive: team.isActive,
		declineMode: team.declineMode,
		signupsOn: team.signupsOn,
		acceptsRequests: team.acceptsRequests,
		showInApp: team.showInApp,
		editsPlans: team.editsPlans,
		description: team.description,
		icon: team.icon,
		color: team.color,
		iconImageKey: team.iconImageKey,
		autoConfirm: team.autoConfirm,
		replyTo: team.replyTo,
		notifyOnAccept: team.notifyOnAccept,
		gapAlertDays: team.gapAlertDays,
		viewerAccess: team.viewerAccess,
		leaders,
		positions: team.teamPositions.map((p) => ({
			id: p.id,
			name: p.name,
			isActive: p.isActive,
			volunteers: p.volunteers
				.map((v) => teamPerson(v.person))
				.sort(byFirstName),
		})),
		members: teamMembers(team.teamPositions),
		serviceTypes: types,
	};
}

/** Everyone on an active position once, with their positions (by name). */
function teamMembers(
	positions: {
		id: string;
		name: string;
		isActive: boolean;
		volunteers: {
			person: Parameters<typeof teamPerson>[0] & {
				servingPreference: { maxPerMonth: number | null } | null;
			};
		}[];
	}[],
): TeamDetail["members"] {
	const byId = new Map<string, TeamDetail["members"][number]>();
	for (const pos of positions.filter((p) => p.isActive)) {
		for (const { person } of pos.volunteers) {
			const row = byId.get(person.id) ?? {
				...teamPerson(person),
				maxPerMonth: person.servingPreference?.maxPerMonth ?? null,
				positions: [],
			};
			row.positions.push({ id: pos.id, name: pos.name });
			byId.set(person.id, row);
		}
	}
	for (const row of byId.values()) {
		row.positions.sort((a, b) => a.name.localeCompare(b.name));
	}
	return [...byId.values()].sort(byFirstName);
}

// ─── Scheduling board (one service) ────────────────────────────────────────

export type BoardOption = { id: string; label: string; warned: boolean };

export type BoardAssignment = {
	id: string;
	status: "unconfirmed" | "confirmed" | "declined";
	personId: string;
	name: string;
	/** Not someone the viewer may see (a child, for leaders). */
	hidden: boolean;
	warnings: string[];
};

export type BoardPosition = {
	id: string;
	name: string;
	/** How many this plan needs (docs/07 § 59). 0 = not needed this time. */
	needed: number;
	/** Spots still open (needed minus those who haven't declined). */
	open: number;
	assignments: BoardAssignment[];
	onTeam: BoardOption[];
	everyoneElse: BoardOption[];
};

export type SchedulingBoard = {
	teams: { name: string; positions: BoardPosition[] }[];
	/** Adults (or anyone, for read_minors) blocked out on this day. */
	blockedOut: string[];
	/** Assignments at positions that have since been archived. */
	archived: {
		id: string;
		positionName: string;
		name: string;
		status: string;
	}[];
};

export async function getSchedulingBoard(
	user: Viewer,
	planId: string,
): Promise<SchedulingBoard | null> {
	if (can(user, "serviceplan.assign")) {
		return boardFor(planId, pickableWhere(user), null);
	}
	// Team leaders (docs/07 § 95): only the teams they lead, adults on
	// those rosters to pick from, nobody 18 or under named.
	const teamIds = user.ledTeamIds ?? [];
	if (teamIds.length === 0) throw new ForbiddenError("serviceplan.assign");
	const board = await boardFor(
		planId,
		{
			deletedAt: null,
			...notMinorWhere(new Date()),
			servePositions: {
				some: { teamPosition: { defaultMinistryId: { in: teamIds } } },
			},
		},
		teamIds,
	);
	if (!board) return null;
	return {
		...board,
		archived: [],
		teams: board.teams.map((t) => ({
			...t,
			positions: t.positions.map((p) => ({ ...p, everyoneElse: [] })),
		})),
	};
}

/**
 * A team leader's view of one service (docs/07 § 63): only their team's
 * positions, only adults on that team's rosters to pick from, and nobody
 * 18 or under named.
 */
export async function getTeamPlanBoard(
	user: Viewer,
	teamId: string,
	planId: string,
): Promise<{ positions: BoardPosition[]; blockedOut: string[] } | null> {
	const leaders = await db.teamLeader.findMany({
		where: { ministryId: teamId },
		select: { personId: true },
	});
	requirePermission(user, "team.lead", {
		leaderPersonIds: leaders.map((l) => l.personId),
	});
	const board = await boardFor(
		planId,
		{
			deletedAt: null,
			...notMinorWhere(new Date()),
			servePositions: {
				some: { teamPosition: { defaultMinistryId: teamId } },
			},
		},
		[teamId],
	);
	if (!board) return null;
	return {
		positions: board.teams
			.flatMap((t) => t.positions)
			.map((p) => ({ ...p, everyoneElse: [] })),
		blockedOut: board.blockedOut,
	};
}

async function boardFor(
	planId: string,
	visible: Prisma.PersonWhereInput,
	onlyTeamIds: string[] | null,
): Promise<SchedulingBoard | null> {
	const plan = await db.servicePlan.findFirst({
		where: { id: planId, deletedAt: null },
		select: {
			id: true,
			serviceTypeId: true,
			event: {
				select: { startsAt: true, campus: { select: { timezone: true } } },
			},
		},
	});
	if (!plan) return null;
	const typeTeams = await teamIdsForType(plan.serviceTypeId);
	const tz = plan.event.campus.timezone;
	const keyOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
	const day = keyOf(plan.event.startsAt);
	const startsAt = plan.event.startsAt;

	const month = day.slice(0, 7);
	const monthStart = new Date(`${month}-01T00:00:00Z`);
	const [
		positions,
		people,
		blockouts,
		sameDay,
		recent,
		here,
		needRows,
		monthRows,
		prefs,
	] = await Promise.all([
		db.teamPosition.findMany({
			where: {
				isActive: true,
				...(onlyTeamIds ? { defaultMinistryId: { in: onlyTeamIds } } : {}),
			},
			orderBy: { name: "asc" },
			select: {
				id: true,
				name: true,
				defaultMinistryId: true,
				defaultMinistry: { select: { name: true, isActive: true } },
				volunteers: { select: { personId: true } },
			},
		}),
		db.person.findMany({
			where: visible,
			orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
			take: 2000,
			select: { id: true, firstName: true, nickname: true, lastName: true },
		}),
		db.blockout.findMany({
			where: {
				startsOn: { lte: new Date(`${day}T00:00:00Z`) },
				endsOn: { gte: new Date(`${day}T00:00:00Z`) },
			},
			select: { personId: true, startsOn: true, endsOn: true },
		}),
		// Other spots within a day either side; filtered to this church day below.
		db.servicePlanAssignment.findMany({
			where: {
				status: { not: "declined" },
				plan: {
					deletedAt: null,
					event: {
						deletedAt: null,
						startsAt: {
							gte: new Date(startsAt.getTime() - 86400000),
							lte: new Date(startsAt.getTime() + 86400000),
						},
					},
				},
			},
			select: {
				personId: true,
				planId: true,
				teamPositionId: true,
				teamPosition: { select: { name: true } },
				plan: { select: { event: { select: { startsAt: true } } } },
			},
		}),
		db.servicePlanAssignment.groupBy({
			by: ["personId"],
			where: {
				status: { not: "declined" },
				plan: {
					deletedAt: null,
					event: {
						deletedAt: null,
						startsAt: {
							gte: new Date(startsAt.getTime() - RECENT_DAYS * 86400000),
							lt: new Date(`${day}T00:00:00Z`),
						},
					},
				},
			},
			_count: { _all: true },
		}),
		db.servicePlanAssignment.findMany({
			where: { planId },
			select: {
				id: true,
				status: true,
				personId: true,
				teamPositionId: true,
				teamPosition: { select: { name: true, isActive: true } },
				person: {
					select: {
						id: true,
						firstName: true,
						nickname: true,
						lastName: true,
						birthdate: true,
						deletedAt: true,
					},
				},
			},
			orderBy: { createdAt: "asc" },
		}),
		db.servicePlanNeed.findMany({
			where: { planId },
			select: { teamPositionId: true, needed: true },
		}),
		// Spots that church month on other plans, for "up to N a month".
		db.servicePlanAssignment.findMany({
			where: {
				status: { not: "declined" },
				planId: { not: planId },
				plan: {
					deletedAt: null,
					event: {
						deletedAt: null,
						startsAt: {
							gte: new Date(monthStart.getTime() - 86400000),
							lt: new Date(monthStart.getTime() + 33 * 86400000),
						},
					},
				},
			},
			select: {
				personId: true,
				plan: { select: { event: { select: { startsAt: true } } } },
			},
		}),
		db.servingPreference.findMany({
			where: { maxPerMonth: { not: null } },
			select: { personId: true, maxPerMonth: true },
		}),
	]);
	const maxOf = new Map(prefs.map((p) => [p.personId, p.maxPerMonth]));
	const monthCount = new Map<string, number>();
	for (const r of monthRows) {
		if (keyOf(r.plan.event.startsAt).slice(0, 7) !== month) continue;
		monthCount.set(r.personId, (monthCount.get(r.personId) ?? 0) + 1);
	}
	const needs = new Map(needRows.map((n) => [n.teamPositionId, n.needed]));

	const visibleIds = new Set(people.map((p) => p.id));
	const blocked = new Map<string, { startsOn: string; endsOn: string }[]>();
	for (const b of blockouts) {
		const list = blocked.get(b.personId) ?? [];
		list.push({ startsOn: dayKey(b.startsOn), endsOn: dayKey(b.endsOn) });
		blocked.set(b.personId, list);
	}
	const recentCount = new Map(recent.map((r) => [r.personId, r._count._all]));
	const sameDayRows = sameDay.filter(
		(s) => keyOf(s.plan.event.startsAt) === day,
	);
	// Team leaders see adults on their team's spots by name, never children.
	const canSee = (a: (typeof here)[number]) =>
		onlyTeamIds
			? !a.person.deletedAt && !isProtectedMinor(a.person.birthdate, new Date())
			: visibleIds.has(a.personId);
	const hereAt = (positionId: string) =>
		here.filter((a) => a.teamPositionId === positionId);

	const facts = (personId: string, positionId: string): CandidateFacts => ({
		blockedOut: blockedOn(blocked.get(personId) ?? [], day),
		sameDay: sameDayRows
			.filter(
				(s) =>
					s.personId === personId &&
					!(s.planId === planId && s.teamPositionId === positionId),
			)
			.map((s) => ({
				positionName: s.teamPosition.name,
				samePlan: s.planId === planId,
			})),
		recentCount: recentCount.get(personId) ?? 0,
		declinedHere: hereAt(positionId).some(
			(a) => a.personId === personId && a.status === "declined",
		),
		maxPerMonth: maxOf.get(personId) ?? null,
		monthCount: monthCount.get(personId) ?? 0,
	});

	const teams = new Map<string, BoardPosition[]>();
	for (const pos of positions) {
		if (pos.defaultMinistry && !pos.defaultMinistry.isActive) continue;
		const rows = hereAt(pos.id);
		// Only the teams this service type uses (docs/07 § 60), plus any
		// position someone is already on.
		if (
			!onlyTeamIds &&
			!positionInType(typeTeams, pos.defaultMinistryId) &&
			!needs.has(pos.id) &&
			rows.length === 0
		)
			continue;
		const teamName = pos.defaultMinistry?.name ?? "Other positions";
		const roster = new Set(pos.volunteers.map((v) => v.personId));
		const taken = new Set(
			rows.filter((a) => a.status !== "declined").map((a) => a.personId),
		);
		const onTeam: BoardOption[] = [];
		const everyoneElse: BoardOption[] = [];
		for (const p of people) {
			if (taken.has(p.id)) continue;
			const w = scheduleWarnings(facts(p.id, pos.id));
			const opt = {
				id: p.id,
				label: optionLabel(nameOf(p), w),
				warned: w.length > 0,
			};
			(roster.has(p.id) ? onTeam : everyoneElse).push(opt);
		}
		const needed = neededFor(needs, pos.id);
		const list = teams.get(teamName) ?? [];
		list.push({
			id: pos.id,
			name: pos.name,
			needed,
			open: openCount(
				needed,
				rows.map((a) => a.status),
			),
			assignments: rows.map((a) => {
				const seen = canSee(a);
				return {
					id: a.id,
					status: a.status,
					personId: a.personId,
					hidden: !seen,
					name: seen ? nameOf(a.person) : "Someone (hidden)",
					warnings: seen
						? scheduleWarnings({
								...facts(a.personId, pos.id),
								declinedHere: false,
							})
						: [],
				};
			}),
			onTeam,
			everyoneElse,
		});
		teams.set(teamName, list);
	}

	const blockedOut = people
		.filter((p) => blocked.has(p.id))
		.map((p) => nameOf(p));
	const archived = here
		.filter((a) => !a.teamPosition.isActive)
		.map((a) => ({
			id: a.id,
			positionName: a.teamPosition.name,
			name: canSee(a) ? nameOf(a.person) : "Someone (hidden)",
			status: a.status,
		}));

	return {
		teams: [...teams.entries()]
			.sort(([a], [b]) =>
				a === "Other positions"
					? 1
					: b === "Other positions"
						? -1
						: a.localeCompare(b),
			)
			.map(([name, positions]) => ({ name, positions })),
		blockedOut,
		archived,
	};
}

// ─── Blockouts ─────────────────────────────────────────────────────────────

export type BlockoutRow = {
	id: string;
	startsOn: string;
	endsOn: string;
	note: string | null;
};

/** Your own blockouts that haven't ended yet. */
export async function listMyBlockouts(user: Viewer): Promise<BlockoutRow[]> {
	if (!user.personId) return [];
	const today = await churchTodayKey();
	const rows = await db.blockout.findMany({
		where: {
			personId: user.personId,
			endsOn: { gte: new Date(`${today}T00:00:00Z`) },
		},
		orderBy: { startsOn: "asc" },
		select: { id: true, startsOn: true, endsOn: true, note: true },
	});
	return rows.map((r) => ({
		id: r.id,
		startsOn: dayKey(r.startsOn),
		endsOn: dayKey(r.endsOn),
		note: r.note,
	}));
}

/** How many weeks of Sundays the blockout page offers: a year (§ 150). */
export const BLOCKOUT_WEEKS = 53;

/**
 * Days to tap on "Dates I can't serve": every Sunday for a year, plus
 * other days that have a service plan. `blocked` = already marked.
 */
export async function blockoutDayList(
	user: Viewer,
): Promise<{ day: string; blocked: boolean }[]> {
	const today = await churchTodayKey();
	const until = new Date(`${addDays(today, BLOCKOUT_WEEKS * 7 + 1)}T00:00:00Z`);
	const [plans, mine] = await Promise.all([
		db.servicePlan.findMany({
			where: {
				deletedAt: null,
				event: {
					deletedAt: null,
					startsAt: { gte: new Date(`${today}T00:00:00Z`), lt: until },
				},
			},
			take: 200,
			select: {
				event: {
					select: { startsAt: true, campus: { select: { timezone: true } } },
				},
			},
		}),
		listMyBlockouts(user),
	]);
	const planDays = plans.map((p) =>
		p.event.startsAt.toLocaleDateString("en-CA", {
			timeZone: p.event.campus.timezone,
		}),
	);
	return blockoutDayChoices(today, BLOCKOUT_WEEKS, planDays).map((day) => ({
		day,
		blocked: dayBlocked(day, mine),
	}));
}

/** Church "today" and a sensible default end for the blockout form. */
export async function blockoutDefaults() {
	const today = await churchTodayKey();
	return { today, maxDay: addDays(today, 2 * 366) };
}

/**
 * Type-a-name search of the whole church for adding people to a serve team
 * or making them a team leader (pastor, Dec 30 2026: the long pick-list
 * couldn't be typed into on an iPad). Every word must match a first name,
 * nickname or last name. Children only for people.read_minors, and never
 * when looking for leaders (who must be adults).
 */
export async function searchPeopleForTeam(
	user: Viewer,
	q: string,
	opts: { adultsOnly?: boolean } = {},
	today = new Date(),
): Promise<{ id: string; name: string }[]> {
	requireTeamsAccess(user);
	const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 4);
	if (words.join("").length < 2) return [];
	const seeMinors = !opts.adultsOnly && can(user, "people.read_minors");
	const rows = await db.person.findMany({
		where: {
			deletedAt: null,
			AND: [
				...words.map((w) => ({
					OR: [
						{ firstName: { contains: w, mode: "insensitive" as const } },
						{ lastName: { contains: w, mode: "insensitive" as const } },
						{ nickname: { contains: w, mode: "insensitive" as const } },
					],
				})),
				...(seeMinors ? [] : [notMinorWhere(today)]),
			],
		},
		orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
		take: 25,
		select: { id: true, firstName: true, nickname: true, lastName: true },
	});
	return rows.map((p) => ({ id: p.id, name: nameOf(p) }));
}
