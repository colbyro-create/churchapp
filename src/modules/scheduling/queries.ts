// Reads for teams, scheduling and blockouts (docs/07 § 47).
// Schedulers (serviceplan.assign) see adults' names to schedule them, even
// without People access; children only with people.read_minors.

import "server-only";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { addDays } from "@/modules/groups/events-rules";
import { churchTodayKey } from "@/modules/groups/queries";
import { neededFor, openCount } from "@/modules/service-planning/plan-rules";
import { positionInType, teamIdsForType } from "./matrix";
import {
	blockedOn,
	type CandidateFacts,
	type DeclineMode,
	optionLabel,
	RECENT_DAYS,
	scheduleWarnings,
} from "./rules";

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
	if (!can(user, "team.manage") && !can(user, "serviceplan.assign")) {
		throw new ForbiddenError("serviceplan.assign");
	}
}

// ─── Teams ─────────────────────────────────────────────────────────────────

export type TeamListRow = {
	id: string;
	name: string;
	isActive: boolean;
	positions: { id: string; name: string; volunteerCount: number }[];
};

export async function listTeams(user: Viewer): Promise<TeamListRow[]> {
	requireTeamsAccess(user);
	const visible = pickableWhere(user);
	const teams = await db.ministry.findMany({
		orderBy: { name: "asc" },
		select: {
			id: true,
			name: true,
			isActive: true,
			teamPositions: {
				where: { isActive: true },
				orderBy: { name: "asc" },
				select: {
					id: true,
					name: true,
					_count: { select: { volunteers: { where: { person: visible } } } },
				},
			},
		},
	});
	return teams.map((t) => ({
		id: t.id,
		name: t.name,
		isActive: t.isActive,
		positions: t.teamPositions.map((p) => ({
			id: p.id,
			name: p.name,
			volunteerCount: p._count.volunteers,
		})),
	}));
}

export type TeamDetail = {
	id: string;
	name: string;
	isActive: boolean;
	declineMode: DeclineMode;
	signupsOn: boolean;
	acceptsRequests: boolean;
	positions: {
		id: string;
		name: string;
		isActive: boolean;
		volunteers: { id: string; name: string }[];
	}[];
	/** Everyone the viewer may add (for the "Add someone" pickers). */
	people: { id: string; name: string }[];
	/** Everyone on the team once, with how often they want to serve. */
	members: { id: string; name: string; maxPerMonth: number | null }[];
};

export async function getTeam(
	user: Viewer,
	id: string,
): Promise<TeamDetail | null> {
	requireTeamsAccess(user);
	const visible = pickableWhere(user);
	const [team, people] = await Promise.all([
		db.ministry.findUnique({
			where: { id },
			select: {
				id: true,
				name: true,
				isActive: true,
				declineMode: true,
				signupsOn: true,
				acceptsRequests: true,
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
										id: true,
										firstName: true,
										nickname: true,
										lastName: true,
										servingPreference: { select: { maxPerMonth: true } },
									},
								},
							},
						},
					},
				},
			},
		}),
		can(user, "serviceplan.assign")
			? db.person.findMany({
					where: visible,
					orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
					take: 2000,
					select: { id: true, firstName: true, nickname: true, lastName: true },
				})
			: Promise.resolve([]),
	]);
	if (!team) return null;
	return {
		id: team.id,
		name: team.name,
		isActive: team.isActive,
		declineMode: team.declineMode,
		signupsOn: team.signupsOn,
		acceptsRequests: team.acceptsRequests,
		positions: team.teamPositions.map((p) => ({
			id: p.id,
			name: p.name,
			isActive: p.isActive,
			volunteers: p.volunteers
				.map((v) => ({ id: v.person.id, name: nameOf(v.person) }))
				.sort((a, b) => a.name.localeCompare(b.name)),
		})),
		people: people.map((p) => ({ id: p.id, name: nameOf(p) })),
		members: [
			...new Map(
				team.teamPositions
					.filter((p) => p.isActive)
					.flatMap((p) => p.volunteers)
					.map((v) => [
						v.person.id,
						{
							id: v.person.id,
							name: nameOf(v.person),
							maxPerMonth: v.person.servingPreference?.maxPerMonth ?? null,
						},
					]),
			).values(),
		].sort((a, b) => a.name.localeCompare(b.name)),
	};
}

// ─── Scheduling board (one service) ────────────────────────────────────────

export type BoardOption = { id: string; label: string; warned: boolean };

export type BoardAssignment = {
	id: string;
	status: "unconfirmed" | "confirmed" | "declined";
	personId: string;
	name: string;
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
	requirePermission(user, "serviceplan.assign");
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
	const visible = pickableWhere(user);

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
			where: { isActive: true },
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
			assignments: rows.map((a) => ({
				id: a.id,
				status: a.status,
				personId: a.personId,
				name: visibleIds.has(a.personId)
					? nameOf(a.person)
					: "Someone (hidden)",
				warnings: visibleIds.has(a.personId)
					? scheduleWarnings({
							...facts(a.personId, pos.id),
							declinedHere: false,
						})
					: [],
			})),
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
			name: visibleIds.has(a.personId) ? nameOf(a.person) : "Someone (hidden)",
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

/** Church "today" and a sensible default end for the blockout form. */
export async function blockoutDefaults() {
	const today = await churchTodayKey();
	return { today, maxDay: addDays(today, 2 * 366) };
}
