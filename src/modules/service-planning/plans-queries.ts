// Reads for the Plans screens (docs/07 § 59): service types, the Plans
// home (month calendar + upcoming plans per type), templates, plan
// neighbors and the printout.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	addDays,
	dayOf,
	monthGrid,
	startOfDay,
	type Ymd,
} from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { positionInType, teamIdsForType } from "@/modules/scheduling/matrix";
import type { ItemKind } from "./plan-rules";

export type ServiceTypeRow = {
	id: string;
	name: string;
	defaultTime: string | null;
	defaultLengthMinutes: number | null;
	location: string | null;
	isActive: boolean;
	templateCount: number;
};

export async function listServiceTypes(
	user: AppUser,
	opts: { includeArchived?: boolean } = {},
): Promise<ServiceTypeRow[]> {
	requirePermission(user, "serviceplan.read");
	const rows = await db.serviceType.findMany({
		where: opts.includeArchived ? {} : { isActive: true },
		orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			defaultTime: true,
			defaultLengthMinutes: true,
			location: true,
			isActive: true,
			_count: { select: { templates: true } },
		},
	});
	return rows.map(({ _count, ...r }) => ({
		...r,
		templateCount: _count.templates,
	}));
}

export type PlanListItem = {
	id: string;
	title: string;
	seriesTitle: string | null;
	/** This week's topic and the series art (docs/07 § 62). */
	topic: string | null;
	seriesImageKey: string | null;
	startsAt: Date;
	updatedAt: Date;
	serviceTypeId: string | null;
	typeName: string;
};

const planListSelect = {
	id: true,
	title: true,
	seriesTitle: true,
	topic: true,
	series: { select: { imageKey: true } },
	updatedAt: true,
	serviceTypeId: true,
	serviceType: { select: { name: true } },
	event: { select: { startsAt: true } },
} as const;

type PlanListDb = {
	id: string;
	title: string;
	seriesTitle: string | null;
	topic: string | null;
	series: { imageKey: string | null } | null;
	updatedAt: Date;
	serviceTypeId: string | null;
	serviceType: { name: string } | null;
	event: { startsAt: Date };
};

const toListItem = (p: PlanListDb): PlanListItem => ({
	id: p.id,
	title: p.title,
	seriesTitle: p.seriesTitle,
	topic: p.topic,
	seriesImageKey: p.series?.imageKey ?? null,
	startsAt: p.event.startsAt,
	updatedAt: p.updatedAt,
	serviceTypeId: p.serviceTypeId,
	typeName: p.serviceType?.name ?? "Other services",
});

export type PlansHome = {
	timezone: string;
	year: number;
	month: number;
	today: Ymd;
	weeks: Ymd[][];
	/** Days in the grid that have a service → the first plan that day. */
	serviceDays: Record<Ymd, string>;
	/** The next few services, any type. */
	upcoming: PlanListItem[];
	types: (ServiceTypeRow & { plans: PlanListItem[] })[];
	/** Upcoming plans with no type (made before types existed). */
	untyped: PlanListItem[];
};

export async function getPlansHome(
	user: AppUser,
	year: number,
	month: number,
	now = new Date(),
): Promise<PlansHome> {
	requirePermission(user, "serviceplan.read");
	const { timezone } = await getChurchPlace();
	const weeks = monthGrid(year, month);
	const first = weeks[0]?.[0] ?? `${year}-01-01`;
	const last = weeks.at(-1)?.at(-1) ?? first;
	const since = new Date(now.getTime() - 12 * 3600 * 1000);
	const live = { deletedAt: null, event: { deletedAt: null } } as const;

	const [types, inMonth, upcoming] = await Promise.all([
		listServiceTypes(user),
		db.servicePlan.findMany({
			where: {
				deletedAt: null,
				event: {
					deletedAt: null,
					startsAt: {
						gte: startOfDay(first, timezone),
						lt: startOfDay(addDays(last, 1), timezone),
					},
				},
			},
			orderBy: { event: { startsAt: "asc" } },
			select: { id: true, event: { select: { startsAt: true } } },
		}),
		db.servicePlan.findMany({
			where: { ...live, event: { deletedAt: null, startsAt: { gte: since } } },
			orderBy: { event: { startsAt: "asc" } },
			take: 200,
			select: planListSelect,
		}),
	]);
	const items = upcoming.map(toListItem);
	return {
		timezone,
		year,
		month,
		today: dayOf(now, timezone),
		weeks,
		serviceDays: inMonth.reduce<Record<Ymd, string>>((acc, p) => {
			const d = dayOf(p.event.startsAt, timezone);
			acc[d] ??= p.id;
			return acc;
		}, {}),
		upcoming: items.slice(0, 6),
		types: types.map((t) => ({
			...t,
			plans: items.filter((p) => p.serviceTypeId === t.id).slice(0, 6),
		})),
		untyped: items
			.filter(
				(p) => !p.serviceTypeId || !types.some((t) => t.id === p.serviceTypeId),
			)
			.slice(0, 6),
	};
}

export type ServiceTypeDetail = ServiceTypeRow & {
	templates: { id: string; name: string; itemCount: number; updatedAt: Date }[];
	plans: PlanListItem[];
};

export async function getServiceType(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<ServiceTypeDetail | null> {
	requirePermission(user, "serviceplan.read");
	const t = await db.serviceType.findUnique({
		where: { id },
		select: {
			id: true,
			name: true,
			defaultTime: true,
			defaultLengthMinutes: true,
			location: true,
			isActive: true,
			templates: {
				orderBy: { name: "asc" },
				select: {
					id: true,
					name: true,
					updatedAt: true,
					_count: { select: { items: true } },
				},
			},
			plans: {
				where: {
					deletedAt: null,
					event: {
						deletedAt: null,
						startsAt: { gte: new Date(now.getTime() - 12 * 3600 * 1000) },
					},
				},
				orderBy: { event: { startsAt: "asc" } },
				take: 20,
				select: planListSelect,
			},
		},
	});
	if (!t) return null;
	return {
		id: t.id,
		name: t.name,
		defaultTime: t.defaultTime,
		defaultLengthMinutes: t.defaultLengthMinutes,
		location: t.location,
		isActive: t.isActive,
		templateCount: t.templates.length,
		templates: t.templates.map((x) => ({
			id: x.id,
			name: x.name,
			updatedAt: x.updatedAt,
			itemCount: x._count.items,
		})),
		plans: t.plans.map(toListItem),
	};
}

export type NeedRow = { id: string; name: string; needed: number };

/** Active positions grouped by team, with a needs map applied (default 1). */
async function positionsWithNeeds(
	needs: ReadonlyMap<string, number>,
	serviceTypeId: string,
) {
	const [positions, typeTeams] = await Promise.all([
		db.teamPosition.findMany({
			where: { isActive: true },
			orderBy: { name: "asc" },
			select: {
				id: true,
				name: true,
				defaultMinistryId: true,
				defaultMinistry: { select: { name: true, isActive: true } },
			},
		}),
		teamIdsForType(serviceTypeId),
	]);
	const teams = new Map<string, NeedRow[]>();
	for (const p of positions) {
		if (p.defaultMinistry && !p.defaultMinistry.isActive) continue;
		// Only the teams this service type uses (docs/07 § 60).
		if (!positionInType(typeTeams, p.defaultMinistryId) && !needs.has(p.id))
			continue;
		const team = p.defaultMinistry?.name ?? "Other positions";
		const list = teams.get(team) ?? [];
		list.push({ id: p.id, name: p.name, needed: needs.get(p.id) ?? 1 });
		teams.set(team, list);
	}
	return [...teams.entries()]
		.sort(([a], [b]) =>
			a === "Other positions"
				? 1
				: b === "Other positions"
					? -1
					: a.localeCompare(b),
		)
		.map(([name, positions]) => ({ name, positions }));
}

export type TemplateDetail = {
	id: string;
	name: string;
	notes: string | null;
	serviceType: { id: string; name: string };
	items: {
		id: string;
		itemType: ItemKind;
		title: string;
		notes: string | null;
		durationSeconds: number | null;
	}[];
	teams: { name: string; positions: NeedRow[] }[];
};

export async function getTemplate(
	user: AppUser,
	id: string,
): Promise<TemplateDetail | null> {
	requirePermission(user, "serviceplan.read");
	const t = await db.planTemplate.findUnique({
		where: { id },
		select: {
			id: true,
			name: true,
			notes: true,
			serviceType: { select: { id: true, name: true } },
			items: {
				orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
				select: {
					id: true,
					itemType: true,
					title: true,
					notes: true,
					durationSeconds: true,
				},
			},
			needs: { select: { teamPositionId: true, needed: true } },
		},
	});
	if (!t) return null;
	return {
		id: t.id,
		name: t.name,
		notes: t.notes,
		serviceType: t.serviceType,
		items: t.items,
		teams: await positionsWithNeeds(
			new Map(t.needs.map((n) => [n.teamPositionId, n.needed])),
			t.serviceType.id,
		),
	};
}

/** Templates for a type, for the "New plan" picker. */
export async function listTemplatesFor(user: AppUser, serviceTypeId: string) {
	requirePermission(user, "serviceplan.read");
	return db.planTemplate.findMany({
		where: { serviceTypeId },
		orderBy: { name: "asc" },
		select: { id: true, name: true },
	});
}

export type PlanHeader = {
	serviceType: { id: string; name: string } | null;
	seriesTitle: string | null;
	prevId: string | null;
	nextId: string | null;
};

/** Type, series, and the previous / next plan of the same type. */
export async function getPlanHeader(
	planId: string,
): Promise<PlanHeader | null> {
	const plan = await db.servicePlan.findFirst({
		where: { id: planId, deletedAt: null },
		select: {
			seriesTitle: true,
			serviceTypeId: true,
			serviceType: { select: { id: true, name: true } },
			event: { select: { startsAt: true } },
		},
	});
	if (!plan) return null;
	const same = {
		deletedAt: null,
		serviceTypeId: plan.serviceTypeId,
		id: { not: planId },
	};
	const [prev, next] = await Promise.all([
		db.servicePlan.findFirst({
			where: {
				...same,
				event: { deletedAt: null, startsAt: { lt: plan.event.startsAt } },
			},
			orderBy: { event: { startsAt: "desc" } },
			select: { id: true },
		}),
		db.servicePlan.findFirst({
			where: {
				...same,
				event: { deletedAt: null, startsAt: { gt: plan.event.startsAt } },
			},
			orderBy: { event: { startsAt: "asc" } },
			select: { id: true },
		}),
	]);
	return {
		serviceType: plan.serviceType,
		seriesTitle: plan.seriesTitle,
		prevId: prev?.id ?? null,
		nextId: next?.id ?? null,
	};
}

export type PrintTeam = {
	name: string;
	positions: { name: string; people: string[] }[];
};

/**
 * Who's serving, for the printout. Only for schedulers; declined people
 * are left off; children show as "Youth volunteer" unless the viewer may
 * see children.
 */
export async function getPrintTeams(
	user: AppUser,
	planId: string,
	now = new Date(),
): Promise<PrintTeam[]> {
	if (!can(user, "serviceplan.assign")) return [];
	const seeMinors = can(user, "people.read_minors");
	const rows = await db.servicePlanAssignment.findMany({
		where: { planId, status: { not: "declined" }, person: { deletedAt: null } },
		orderBy: [{ teamPosition: { name: "asc" } }, { createdAt: "asc" }],
		select: {
			status: true,
			teamPosition: {
				select: { name: true, defaultMinistry: { select: { name: true } } },
			},
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
		},
	});
	const teams = new Map<string, Map<string, string[]>>();
	for (const r of rows) {
		const team = r.teamPosition.defaultMinistry?.name ?? "Other positions";
		const byPos = teams.get(team) ?? new Map<string, string[]>();
		const name =
			!seeMinors && isProtectedMinor(r.person.birthdate, now)
				? "Youth volunteer"
				: `${r.person.nickname || r.person.firstName} ${r.person.lastName}`.trim();
		const list = byPos.get(r.teamPosition.name) ?? [];
		list.push(r.status === "unconfirmed" ? `${name} (?)` : name);
		byPos.set(r.teamPosition.name, list);
		teams.set(team, byPos);
	}
	return [...teams.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, byPos]) => ({
			name,
			positions: [...byPos.entries()].map(([n, people]) => ({
				name: n,
				people,
			})),
		}));
}

/** Every active team, ticked when it serves at this type (docs/07 § 60). */
export async function listTypeTeams(user: AppUser, serviceTypeId: string) {
	requirePermission(user, "serviceplan.read");
	const [teams, chosen] = await Promise.all([
		db.ministry.findMany({
			where: { isActive: true },
			orderBy: { name: "asc" },
			select: {
				id: true,
				name: true,
				_count: { select: { teamPositions: { where: { isActive: true } } } },
			},
		}),
		teamIdsForType(serviceTypeId),
	]);
	return {
		allTeams: chosen === null,
		teams: teams.map((t) => ({
			id: t.id,
			name: t.name,
			positionCount: t._count.teamPositions,
			chosen: chosen?.has(t.id) ?? false,
		})),
	};
}
