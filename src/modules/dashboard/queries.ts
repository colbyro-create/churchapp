// Reads for the Home "My Dashboard" leader cards.
//
// All gated by `dashboard.leader_cards` (admin + planner/leader). People 18
// and under are filtered out for everyone except admins (docs/07: children
// are visible to admins and staff only).

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	daysUntilNextBirthday,
	isProtectedMinor,
	unplannedSundays,
} from "./dates";

export type BirthdayRow = {
	personId: string;
	name: string;
	daysAway: number;
};

export type NewProfileRow = { personId: string; name: string; createdAt: Date };

export type PlanForecastRow = {
	id: string;
	title: string;
	startsAt: Date;
	timezone: string;
	assignmentCount: number;
};

const canSeeMinors = (user: AppUser) => can(user, "people.read_minors");

export async function listUpcomingBirthdays(
	user: AppUser,
	{ withinDays = 30, today = new Date() } = {},
): Promise<BirthdayRow[]> {
	requirePermission(user, "dashboard.leader_cards");
	requirePermission(user, "people.read");
	const people = await db.person.findMany({
		where: { deletedAt: null, birthdate: { not: null } },
		select: { id: true, firstName: true, lastName: true, birthdate: true },
	});
	return people
		.filter((p) => canSeeMinors(user) || !isProtectedMinor(p.birthdate, today))
		.map((p) => ({
			personId: p.id,
			name: `${p.firstName} ${p.lastName}`.trim(),
			daysAway: daysUntilNextBirthday(p.birthdate as Date, today),
		}))
		.filter((r) => r.daysAway <= withinDays)
		.sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name))
		.slice(0, 6);
}

export type AnniversaryRow = {
	personId: string;
	name: string;
	daysAway: number;
	/** Years they'll be celebrating. */
	years: number;
};

/** Wedding anniversaries in the next `withinDays` days (adults only). */
export async function listUpcomingAnniversaries(
	user: AppUser,
	{ withinDays = 30, today = new Date() } = {},
): Promise<AnniversaryRow[]> {
	requirePermission(user, "dashboard.leader_cards");
	requirePermission(user, "people.read");
	const people = await db.person.findMany({
		where: { deletedAt: null, anniversary: { not: null } },
		select: {
			id: true,
			firstName: true,
			lastName: true,
			birthdate: true,
			anniversary: true,
		},
	});
	return people
		.filter((p) => canSeeMinors(user) || !isProtectedMinor(p.birthdate, today))
		.map((p) => {
			const date = p.anniversary as Date;
			const daysAway = daysUntilNextBirthday(date, today);
			const next = new Date(today.getTime() + daysAway * 24 * 60 * 60 * 1000);
			return {
				personId: p.id,
				name: `${p.firstName} ${p.lastName}`.trim(),
				daysAway,
				years: next.getUTCFullYear() - date.getUTCFullYear(),
			};
		})
		.filter((r) => r.daysAway <= withinDays && r.years > 0)
		.sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name))
		.slice(0, 6);
}

export async function listNewProfiles(
	user: AppUser,
	{ withinDays = 30, today = new Date() } = {},
): Promise<{ total: number; recent: NewProfileRow[] }> {
	requirePermission(user, "dashboard.leader_cards");
	requirePermission(user, "people.read");
	const since = new Date(today.getTime() - withinDays * 24 * 60 * 60 * 1000);
	const people = await db.person.findMany({
		where: { deletedAt: null, createdAt: { gte: since } },
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			firstName: true,
			lastName: true,
			birthdate: true,
			createdAt: true,
		},
		take: 200,
	});
	const visible = people.filter(
		(p) => canSeeMinors(user) || !isProtectedMinor(p.birthdate, today),
	);
	return {
		total: visible.length,
		recent: visible.slice(0, 5).map((p) => ({
			personId: p.id,
			name: `${p.firstName} ${p.lastName}`.trim(),
			createdAt: p.createdAt,
		})),
	};
}

export async function listPlansForecast(
	user: AppUser,
	{ today = new Date() } = {},
): Promise<PlanForecastRow[]> {
	requirePermission(user, "dashboard.leader_cards");
	requirePermission(user, "serviceplan.read");
	const plans = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			event: { deletedAt: null, startsAt: { gte: today } },
		},
		orderBy: { event: { startsAt: "asc" } },
		take: 3,
		select: {
			id: true,
			title: true,
			event: {
				select: { startsAt: true, campus: { select: { timezone: true } } },
			},
			_count: { select: { assignments: true } },
		},
	});
	return plans.map((p) => ({
		id: p.id,
		title: p.title,
		startsAt: p.event.startsAt,
		timezone: p.event.campus.timezone,
		assignmentCount: p._count.assignments,
	}));
}

/** Sundays in the next 10 weeks with no service plan ("YYYY-MM-DD"). */
export async function listUnplannedSundays(
	user: AppUser,
	{ today = new Date(), weeks = 10 } = {},
): Promise<string[]> {
	requirePermission(user, "dashboard.leader_cards");
	requirePermission(user, "serviceplan.read");
	const { timezone } = await getChurchPlace();
	const plans = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			event: {
				deletedAt: null,
				startsAt: {
					gte: new Date(today.getTime() - 86_400_000),
					lte: new Date(today.getTime() + (weeks * 7 + 1) * 86_400_000),
				},
			},
		},
		select: { event: { select: { startsAt: true } } },
	});
	return unplannedSundays(
		plans.map((p) => p.event.startsAt),
		today,
		timezone,
		weeks,
	);
}
