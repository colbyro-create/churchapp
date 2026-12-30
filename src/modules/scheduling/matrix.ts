// The schedule matrix and "Fill open spots" (docs/07 § 60). Reads only;
// the writes are in actions.ts. Schedulers (serviceplan.assign) see
// adults' names; children only with people.read_minors, and "Fill open
// spots" never picks children (leaders schedule youth by hand).

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { addDays } from "@/modules/groups/events-rules";
import { neededFor, openCount } from "@/modules/service-planning/plan-rules";
import {
	type FillInput,
	type FillPerson,
	type FillPick,
	type FillPlan,
	monthOf,
	planFill,
} from "./fill";
import {
	blockedOn,
	type DayRange,
	optionLabel,
	scheduleWarnings,
	shortName,
} from "./rules";

const MAX_PLANS = 16;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const fullName = (p: {
	firstName: string;
	nickname: string | null;
	lastName: string;
}) => `${p.nickname || p.firstName} ${p.lastName}`.trim();

/** Teams chosen for a service type, or null when it uses every team. */
export async function teamIdsForType(
	serviceTypeId: string | null,
): Promise<Set<string> | null> {
	if (!serviceTypeId) return null;
	const rows = await db.serviceTypeTeam.findMany({
		where: { serviceTypeId },
		select: { ministryId: true },
	});
	return rows.length ? new Set(rows.map((r) => r.ministryId)) : null;
}

/** Does this position serve at a plan whose type picked `teams`? */
export function positionInType(
	teams: ReadonlySet<string> | null,
	ministryId: string | null,
): boolean {
	return teams === null || (ministryId !== null && teams.has(ministryId));
}

type Status = "unconfirmed" | "confirmed" | "declined";

/** Everything the matrix and the fill need about a set of plans. */
async function loadFacts(planIds: string[]) {
	const plans = await db.servicePlan.findMany({
		where: {
			id: { in: planIds.slice(0, MAX_PLANS) },
			deletedAt: null,
			event: { deletedAt: null },
		},
		orderBy: { event: { startsAt: "asc" } },
		select: {
			id: true,
			title: true,
			serviceTypeId: true,
			seriesId: true,
			seriesTitle: true,
			topic: true,
			series: { select: { imageKey: true } },
			serviceType: { select: { name: true } },
			event: {
				select: { startsAt: true, campus: { select: { timezone: true } } },
			},
			needs: { select: { teamPositionId: true, needed: true } },
			assignments: {
				orderBy: { createdAt: "asc" },
				select: {
					id: true,
					teamPositionId: true,
					personId: true,
					status: true,
					notifiedAt: true,
					nudgedAt: true,
					person: {
						select: {
							firstName: true,
							nickname: true,
							lastName: true,
							birthdate: true,
						},
					},
				},
			},
		},
	});
	const tz = plans[0]?.event.campus.timezone ?? "America/Chicago";
	const keyOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
	const typeIds = [
		...new Set(plans.map((p) => p.serviceTypeId).filter(Boolean)),
	] as string[];
	const typeTeams = new Map<string, Set<string> | null>();
	for (const t of typeIds) typeTeams.set(t, await teamIdsForType(t));

	const first = plans[0] ? keyOf(plans[0].event.startsAt) : null;
	const lastPlan = plans.at(-1);
	const last = lastPlan ? keyOf(lastPlan.event.startsAt) : null;
	const from = first ? `${monthOf(first)}-01` : null;
	const to = last
		? addDays(`${monthOf(addDays(`${monthOf(last)}-28`, 7))}-01`, -1)
		: null;

	const [positions, others, blockouts] = await Promise.all([
		db.teamPosition.findMany({
			where: { isActive: true },
			orderBy: { name: "asc" },
			select: {
				id: true,
				name: true,
				defaultMinistryId: true,
				defaultMinistry: {
					select: { name: true, isActive: true, color: true, icon: true },
				},
				volunteers: {
					select: {
						person: {
							select: {
								id: true,
								firstName: true,
								nickname: true,
								lastName: true,
								birthdate: true,
								deletedAt: true,
								servingPreference: { select: { maxPerMonth: true } },
							},
						},
					},
				},
			},
		}),
		from && to
			? db.servicePlanAssignment.findMany({
					where: {
						status: { not: "declined" },
						plan: {
							deletedAt: null,
							event: {
								deletedAt: null,
								startsAt: {
									gte: new Date(`${addDays(from, -1)}T00:00:00Z`),
									lt: new Date(`${addDays(to, 2)}T00:00:00Z`),
								},
							},
						},
					},
					select: {
						planId: true,
						teamPositionId: true,
						personId: true,
						teamPosition: { select: { name: true } },
						plan: { select: { event: { select: { startsAt: true } } } },
					},
				})
			: Promise.resolve([]),
		first && last
			? db.blockout.findMany({
					where: {
						startsOn: { lte: new Date(`${last}T00:00:00Z`) },
						endsOn: { gte: new Date(`${first}T00:00:00Z`) },
					},
					select: { personId: true, startsOn: true, endsOn: true },
				})
			: Promise.resolve([]),
	]);

	const now = new Date();
	const people = new Map<string, FillPerson>();
	const roster = new Map<string, string[]>();
	const blockedBy = new Map<string, DayRange[]>();
	for (const b of blockouts) {
		const list = blockedBy.get(b.personId) ?? [];
		list.push({ startsOn: dayKey(b.startsOn), endsOn: dayKey(b.endsOn) });
		blockedBy.set(b.personId, list);
	}
	for (const pos of positions) {
		const ids: string[] = [];
		for (const v of pos.volunteers) {
			const p = v.person;
			if (p.deletedAt) continue;
			ids.push(p.id);
			if (!people.has(p.id)) {
				people.set(p.id, {
					id: p.id,
					name: fullName(p),
					isMinor: isProtectedMinor(p.birthdate, now),
					maxPerMonth: p.servingPreference?.maxPerMonth ?? null,
					blockouts: blockedBy.get(p.id) ?? [],
				});
			}
		}
		roster.set(pos.id, ids);
	}

	// Spots people already hold that church day / month (not declined).
	const busyDays = new Map<string, Set<string>>();
	const monthCounts = new Map<string, number>();
	const load = new Map<string, number>();
	const sameDayNames = new Map<
		string,
		{ planId: string; positionId: string; name: string }[]
	>();
	for (const a of others) {
		const day = keyOf(a.plan.event.startsAt);
		const days = busyDays.get(a.personId) ?? new Set<string>();
		days.add(day);
		busyDays.set(a.personId, days);
		const mk = `${a.personId}|${monthOf(day)}`;
		monthCounts.set(mk, (monthCounts.get(mk) ?? 0) + 1);
		load.set(a.personId, (load.get(a.personId) ?? 0) + 1);
		const sk = `${a.personId}|${day}`;
		const list = sameDayNames.get(sk) ?? [];
		list.push({
			planId: a.planId,
			positionId: a.teamPositionId,
			name: a.teamPosition.name,
		});
		sameDayNames.set(sk, list);
	}

	const activePositions = positions.filter(
		(p) => !p.defaultMinistry || p.defaultMinistry.isActive,
	);
	const fillPlans: FillPlan[] = plans.map((plan) => {
		const teams = plan.serviceTypeId
			? (typeTeams.get(plan.serviceTypeId) ?? null)
			: null;
		const needs = new Map(plan.needs.map((n) => [n.teamPositionId, n.needed]));
		return {
			id: plan.id,
			dayKey: keyOf(plan.event.startsAt),
			positions: activePositions.map((pos) => {
				const rows = plan.assignments.filter(
					(a) => a.teamPositionId === pos.id,
				);
				const inType =
					positionInType(teams, pos.defaultMinistryId) || needs.has(pos.id);
				const needed = inType ? neededFor(needs, pos.id) : 0;
				return {
					id: pos.id,
					open: openCount(
						needed,
						rows.map((r) => r.status),
					),
					personIds: rows.map((r) => r.personId),
				};
			}),
		};
	});

	const input: FillInput = {
		plans: fillPlans,
		roster,
		people,
		busyDays,
		monthCounts,
		load,
	};
	return {
		plans,
		positions: activePositions,
		input,
		keyOf,
		sameDayNames,
		typeTeams,
		tz,
	};
}

// ─── Plans to show ─────────────────────────────────────────────────────────

export type MatrixParams = {
	typeId: string | null;
	/** "YYYY-MM" church month. */
	month: string;
	/** Exact plans picked in "Choose services" (overrides the month). */
	planIds: string[];
	/** Previous / next plans from now instead of a month (docs/07 § 62). */
	count?: { prev: number; next: number } | null;
};

/** The last `prev` plans before now and the next `next` from now. */
async function plansAroundNow(
	typeId: string | null,
	count: { prev: number; next: number },
	now: Date,
): Promise<string[]> {
	const where = {
		deletedAt: null,
		...(typeId ? { serviceTypeId: typeId } : {}),
	};
	// A service still counts as "next" for the rest of its day.
	const cut = new Date(now.getTime() - 12 * 3600000);
	const [before, after] = await Promise.all([
		count.prev
			? db.servicePlan.findMany({
					where: {
						...where,
						event: { deletedAt: null, startsAt: { lt: cut } },
					},
					orderBy: { event: { startsAt: "desc" } },
					take: count.prev,
					select: { id: true },
				})
			: [],
		db.servicePlan.findMany({
			where: { ...where, event: { deletedAt: null, startsAt: { gte: cut } } },
			orderBy: { event: { startsAt: "asc" } },
			take: count.next,
			select: { id: true },
		}),
	]);
	return [...before.reverse(), ...after].map((p) => p.id).slice(0, MAX_PLANS);
}

/** Plans in a church month (and type), in date order. */
async function plansInMonth(typeId: string | null, month: string, months = 1) {
	const from = `${month}-01`;
	const end = addDays(
		`${monthOf(addDays(`${month}-28`, 31 * (months - 1) + 7))}-01`,
		-1,
	);
	const rows = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			...(typeId ? { serviceTypeId: typeId } : {}),
			event: {
				deletedAt: null,
				startsAt: {
					gte: new Date(`${addDays(from, -1)}T00:00:00Z`),
					lt: new Date(`${addDays(end, 2)}T00:00:00Z`),
				},
			},
		},
		orderBy: { event: { startsAt: "asc" } },
		take: 60,
		select: {
			id: true,
			title: true,
			event: {
				select: { startsAt: true, campus: { select: { timezone: true } } },
			},
		},
	});
	return rows
		.map((r) => ({
			id: r.id,
			title: r.title,
			startsAt: r.event.startsAt,
			day: r.event.startsAt.toLocaleDateString("en-CA", {
				timeZone: r.event.campus.timezone,
			}),
		}))
		.filter((r) => r.day >= from && r.day <= end);
}

/** The service types, the "Choose services" list and the plans to show. */
async function resolvePlans(params: MatrixParams) {
	const types = await db.serviceType.findMany({
		where: { isActive: true },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true },
	});
	const typeId =
		params.typeId && types.some((t) => t.id === params.typeId)
			? params.typeId
			: null;
	const choices = await plansInMonth(typeId, params.month, 3);
	const ids = params.planIds.length
		? params.planIds.slice(0, MAX_PLANS)
		: params.count
			? await plansAroundNow(typeId, params.count, new Date())
			: choices
					.filter((c) => monthOf(c.day) === params.month)
					.map((c) => c.id)
					.slice(0, MAX_PLANS);
	return { types, typeId, choices, ids };
}

/** Plan ids the matrix would show, for the "Fill open spots" page. */
export async function matrixPlanIds(
	user: AppUser,
	params: MatrixParams,
): Promise<string[]> {
	requirePermission(user, "serviceplan.assign");
	return (await resolvePlans(params)).ids;
}

// ─── The matrix ────────────────────────────────────────────────────────────

export type MatrixPerson = {
	assignmentId: string;
	status: Status;
	name: string;
	/** False for children the viewer may not see. */
	visible: boolean;
	/** The "you're scheduled" notice went out (docs/07 § 146). */
	notified: boolean;
	/** Last Nudge / reminder (docs/07 § 156). */
	nudgedAt: Date | null;
};

export type MatrixCell = {
	people: MatrixPerson[];
	needed: number;
	open: number;
	/** Roster members who could be added, with warnings in the label. */
	options: { id: string; label: string; warned: boolean }[];
};

export type ScheduleMatrix = {
	types: { id: string; name: string }[];
	typeId: string | null;
	month: string;
	/** Plans of the next three months, for "Choose services". */
	choices: { id: string; title: string; day: string }[];
	picked: boolean;
	count: { prev: number; next: number } | null;
	plans: {
		id: string;
		title: string;
		startsAt: Date;
		timezone: string;
		/** Sermon series + this week's topic (docs/07 § 62). */
		seriesId: string | null;
		seriesTitle: string | null;
		topic: string | null;
		seriesImageKey: string | null;
	}[];
	teams: {
		name: string;
		/** The team's look (docs/07 § 88), for its colour dot. */
		color: string | null;
		icon: string | null;
		positions: { id: string; name: string; cells: MatrixCell[] }[];
	}[];
	/** How many spots "Fill open spots" would fill right now. */
	fillCount: number;
	openCount: number;
};

export async function getScheduleMatrix(
	user: AppUser,
	params: MatrixParams,
): Promise<ScheduleMatrix> {
	// Schedulers see every team; team leaders only the teams they lead
	// (docs/07 § 95).
	const scope = can(user, "serviceplan.assign")
		? null
		: new Set(user.ledTeamIds ?? []);
	if (scope && scope.size === 0) {
		requirePermission(user, "serviceplan.assign");
	}
	const seeMinors = can(user, "people.read_minors");
	const { types, typeId, choices, ids } = await resolvePlans(params);
	const f = await loadFacts(ids);
	const now = new Date();

	const teams = new Map<string, ScheduleMatrix["teams"][number]["positions"]>();
	const looks = new Map<
		string,
		{ color: string | null; icon: string | null }
	>();
	let open = 0;
	for (const [pi, pos] of f.positions.entries()) {
		if (scope && !(pos.defaultMinistryId && scope.has(pos.defaultMinistryId)))
			continue;
		const cells: MatrixCell[] = f.plans.map((plan, i) => {
			const fp = f.input.plans[i] as FillPlan;
			const spot = fp.positions[pi] as FillPlan["positions"][number];
			const rows = plan.assignments.filter((a) => a.teamPositionId === pos.id);
			const needs = new Map(
				plan.needs.map((n) => [n.teamPositionId, n.needed]),
			);
			const teamsOfType = plan.serviceTypeId
				? (f.typeTeams.get(plan.serviceTypeId) ?? null)
				: null;
			const needed =
				positionInType(teamsOfType, pos.defaultMinistryId) || needs.has(pos.id)
					? neededFor(needs, pos.id)
					: 0;
			open += Math.max(spot.open, 0);
			const active = new Set(
				rows.filter((r) => r.status !== "declined").map((r) => r.personId),
			);
			const month = monthOf(fp.dayKey);
			const options = (f.input.roster.get(pos.id) ?? [])
				.map((id) => f.input.people.get(id) as FillPerson)
				.filter((p) => p && !active.has(p.id) && (seeMinors || !p.isMinor))
				.sort((a, b) => a.name.localeCompare(b.name))
				.map((p) => {
					const w = scheduleWarnings({
						blockedOut: blockedOn(p.blockouts, fp.dayKey),
						sameDay: (f.sameDayNames.get(`${p.id}|${fp.dayKey}`) ?? []).map(
							(s) => ({ positionName: s.name, samePlan: s.planId === plan.id }),
						),
						recentCount: 0,
						declinedHere: rows.some(
							(r) => r.personId === p.id && r.status === "declined",
						),
						maxPerMonth: p.maxPerMonth,
						monthCount: f.input.monthCounts.get(`${p.id}|${month}`) ?? 0,
					});
					return {
						id: p.id,
						label: optionLabel(p.name, w),
						warned: w.length > 0,
					};
				});
			return {
				needed,
				open: spot.open,
				options,
				people: rows.map((a) => {
					const visible =
						seeMinors || !isProtectedMinor(a.person.birthdate, now);
					return {
						assignmentId: a.id,
						status: a.status,
						visible,
						notified: a.notifiedAt !== null,
						nudgedAt: a.nudgedAt,
						name: visible
							? shortName(
									a.person.firstName,
									a.person.nickname,
									a.person.lastName,
								)
							: "Someone (hidden)",
					};
				}),
			};
		});
		// Hide positions that serve at none of these plans (and have no one on).
		const used = cells.some((c) => c.needed > 0 || c.people.length > 0);
		if (!used) continue;
		const teamName = pos.defaultMinistry?.name ?? "Other positions";
		if (pos.defaultMinistry && !looks.has(teamName))
			looks.set(teamName, {
				color: pos.defaultMinistry.color,
				icon: pos.defaultMinistry.icon,
			});
		const list = teams.get(teamName) ?? [];
		list.push({ id: pos.id, name: pos.name, cells });
		teams.set(teamName, list);
	}

	return {
		types,
		typeId,
		month: params.month,
		choices,
		picked: params.planIds.length > 0,
		count: params.count ?? null,
		plans: f.plans.map((p) => ({
			id: p.id,
			title: p.title,
			startsAt: p.event.startsAt,
			timezone: p.event.campus.timezone,
			seriesId: p.seriesId,
			seriesTitle: p.seriesTitle,
			topic: p.topic,
			seriesImageKey: p.series?.imageKey ?? null,
		})),
		teams: [...teams.entries()]
			.sort(([a], [b]) =>
				a === "Other positions"
					? 1
					: b === "Other positions"
						? -1
						: a.localeCompare(b),
			)
			.map(([name, positions]) => ({
				name,
				color: looks.get(name)?.color ?? null,
				icon: looks.get(name)?.icon ?? null,
				positions,
			})),
		// "Fill open spots" is for schedulers only.
		fillCount: scope ? 0 : planFill(f.input).length,
		openCount: open,
	};
}

// ─── Fill open spots ───────────────────────────────────────────────────────

export type FillPreviewRow = FillPick & {
	day: string;
	planTitle: string;
	positionName: string;
	teamName: string;
	personName: string;
};

export type FillPreview = {
	rows: FillPreviewRow[];
	/** Open spots nobody could fill (no one free on the roster). */
	unfilled: {
		day: string;
		planTitle: string;
		positionName: string;
		count: number;
	}[];
};

export async function getFillPreview(
	user: AppUser,
	planIds: string[],
): Promise<FillPreview> {
	requirePermission(user, "serviceplan.assign");
	const f = await loadFacts(planIds);
	const picks = planFill(f.input);
	const planById = new Map(f.plans.map((p) => [p.id, p]));
	const posById = new Map(f.positions.map((p) => [p.id, p]));
	const rows = picks.map((pick) => {
		const plan = planById.get(pick.planId);
		const pos = posById.get(pick.positionId);
		return {
			...pick,
			day: plan ? f.keyOf(plan.event.startsAt) : "",
			planTitle: plan?.title ?? "",
			positionName: pos?.name ?? "",
			teamName: pos?.defaultMinistry?.name ?? "Other positions",
			personName: f.input.people.get(pick.personId)?.name ?? "",
		};
	});
	const filled = new Map<string, number>();
	for (const p of picks) {
		const k = `${p.planId}|${p.positionId}`;
		filled.set(k, (filled.get(k) ?? 0) + 1);
	}
	const unfilled: FillPreview["unfilled"] = [];
	for (const fp of f.input.plans) {
		const plan = planById.get(fp.id);
		for (const spot of fp.positions) {
			const left = spot.open - (filled.get(`${fp.id}|${spot.id}`) ?? 0);
			if (left > 0)
				unfilled.push({
					day: fp.dayKey,
					planTitle: plan?.title ?? "",
					positionName: posById.get(spot.id)?.name ?? "",
					count: left,
				});
		}
	}
	return { rows, unfilled };
}

/** Fresh facts for re-checking picks when saving (actions.ts). */
export async function fillFactsFor(planIds: string[]) {
	const f = await loadFacts(planIds);
	return f.input;
}
