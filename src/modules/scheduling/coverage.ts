// Filling a spot (docs/07 § 48): who's free to cover it, what happens after
// a decline (per the team's setting), open spots a volunteer can take, and
// teammates they can ask to replace them. Self-service is adults only.

import "server-only";
import { audit } from "@/lib/audit/log";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { neededFor, openCount } from "@/modules/service-planning/plan-rules";
import {
	declineAlertLater,
	declineSnapshot,
	openSpotLater,
	scheduledLater,
} from "./notify";
import {
	blockedOn,
	claimAllowed,
	type DeclineMode,
	type DeclineOutcome,
	eligibleForSpot,
	pickNext,
	RECENT_DAYS,
	type SpotCandidate,
	shortName,
} from "./rules";

const DAY = 86400000;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

type PlanDay = { planId: string; startsAt: Date; timezone: string };

const keyIn = (d: Date, tz: string) =>
	d.toLocaleDateString("en-CA", { timeZone: tz });

/**
 * Facts about each person for a spot on this plan's church day: blocked
 * out, already serving that day (not counting `ignorePosition` on this
 * plan), and times served in the 4 weeks before.
 */
export async function candidateFacts(
	plan: PlanDay,
	people: ReadonlyArray<{
		id: string;
		firstName: string;
		nickname: string | null;
		lastName: string;
		birthdate: Date | null;
	}>,
	ignorePositionId: string | null,
	now = new Date(),
): Promise<SpotCandidate[]> {
	if (!people.length) return [];
	const ids = people.map((p) => p.id);
	const day = keyIn(plan.startsAt, plan.timezone);
	const dayDate = new Date(`${day}T00:00:00Z`);
	const [blocks, sameDay, recent] = await Promise.all([
		db.blockout.findMany({
			where: {
				personId: { in: ids },
				startsOn: { lte: dayDate },
				endsOn: { gte: dayDate },
			},
			select: { personId: true, startsOn: true, endsOn: true },
		}),
		db.servicePlanAssignment.findMany({
			where: {
				personId: { in: ids },
				status: { not: "declined" },
				plan: {
					deletedAt: null,
					event: {
						deletedAt: null,
						startsAt: {
							gte: new Date(plan.startsAt.getTime() - DAY),
							lte: new Date(plan.startsAt.getTime() + DAY),
						},
					},
				},
			},
			select: {
				personId: true,
				planId: true,
				teamPositionId: true,
				plan: { select: { event: { select: { startsAt: true } } } },
			},
		}),
		db.servicePlanAssignment.groupBy({
			by: ["personId"],
			where: {
				personId: { in: ids },
				status: { not: "declined" },
				plan: {
					deletedAt: null,
					event: {
						deletedAt: null,
						startsAt: {
							gte: new Date(plan.startsAt.getTime() - RECENT_DAYS * DAY),
							lt: dayDate,
						},
					},
				},
			},
			_count: { _all: true },
		}),
	]);
	const count = new Map(recent.map((r) => [r.personId, r._count._all]));
	return people.map((p) => ({
		personId: p.id,
		name: shortName(p.firstName, p.nickname, p.lastName),
		isMinor: isProtectedMinor(p.birthdate, now),
		blockedOut: blockedOn(
			blocks
				.filter((b) => b.personId === p.id)
				.map((b) => ({
					startsOn: dayKey(b.startsOn),
					endsOn: dayKey(b.endsOn),
				})),
			day,
		),
		servingThatDay: sameDay.some(
			(s) =>
				s.personId === p.id &&
				keyIn(s.plan.event.startsAt, plan.timezone) === day &&
				!(s.planId === plan.planId && s.teamPositionId === ignorePositionId),
		),
		recentCount: count.get(p.id) ?? 0,
	}));
}

const personSelect = {
	id: true,
	firstName: true,
	nickname: true,
	lastName: true,
	birthdate: true,
} as const;

/** Everyone on a position's roster, with facts for this plan. */
export async function rosterCandidates(
	plan: PlanDay,
	positionId: string,
	now = new Date(),
): Promise<SpotCandidate[]> {
	const roster = await db.positionVolunteer.findMany({
		where: { teamPositionId: positionId, person: { deletedAt: null } },
		select: { person: { select: personSelect } },
	});
	return candidateFacts(
		plan,
		roster.map((r) => r.person),
		positionId,
		now,
	);
}

const spotSelect = {
	id: true,
	status: true,
	personId: true,
	teamPositionId: true,
	teamPosition: {
		select: {
			defaultMinistry: {
				select: { declineMode: true, signupsOn: true, isActive: true },
			},
		},
	},
	plan: {
		select: {
			id: true,
			event: {
				select: { startsAt: true, campus: { select: { timezone: true } } },
			},
		},
	},
} as const;

/** The team's "can't serve" setting for a position (no team → leaders). */
export function teamMode(t: {
	defaultMinistry: { declineMode: DeclineMode; isActive: boolean } | null;
}): DeclineMode {
	return t.defaultMinistry?.isActive ? t.defaultMinistry.declineMode : "leader";
}

/**
 * Right after a spot is declined: follow the team's setting, then tell the
 * schedulers what happened. Returns what was done (for tests).
 */
export async function handleDecline(
	assignmentId: string,
	actorUserId: string,
	now = new Date(),
): Promise<DeclineOutcome> {
	const a = await db.servicePlanAssignment.findUnique({
		where: { id: assignmentId },
		select: spotSelect,
	});
	const snap = await declineSnapshot(assignmentId, now);
	if (!a || !snap || a.status !== "declined") return { kind: "leader" };
	const plan = {
		planId: a.plan.id,
		startsAt: a.plan.event.startsAt,
		timezone: a.plan.event.campus.timezone,
	};
	const mode = teamMode(a.teamPosition);
	let outcome: DeclineOutcome = { kind: "leader" };

	if (mode === "open_to_team") {
		const free = (await rosterCandidates(plan, a.teamPositionId, now)).filter(
			(c) => eligibleForSpot(c, a.personId),
		);
		openSpotLater(
			snap,
			free.map((c) => c.personId),
		);
		outcome = { kind: "open_to_team", asked: free.length };
	} else if (mode === "auto") {
		const next = pickNext(await rosterCandidates(plan, a.teamPositionId, now), [
			a.personId,
		]);
		if (next) {
			// Only if it's still the same declined spot. (If the next person
			// once declined this position too, their old row blocks the move.)
			const moved = await db.servicePlanAssignment
				.updateMany({
					where: { id: a.id, status: "declined", personId: a.personId },
					data: {
						personId: next.personId,
						status: "unconfirmed",
						respondedAt: null,
						notes: null,
						reminderSentAt: null,
					},
				})
				.catch(() => ({ count: 0 }));
			if (moved.count) {
				await audit({
					actorUserId,
					action: "serviceplan.assignment_auto_asked",
					entityType: "ServicePlanAssignment",
					entityId: a.id,
					metadata: { declinedBy: a.personId, asked: next.personId },
				});
				scheduledLater(a.id);
				outcome = { kind: "auto", coverName: next.name };
			}
		}
		if (outcome.kind !== "auto") outcome = { kind: "auto", coverName: null };
	}
	declineAlertLater(snap, outcome);
	return outcome;
}

// ─── For volunteers ────────────────────────────────────────────────────────

export type OpenSpot = {
	planId: string;
	planTitle: string;
	startsAt: Date;
	timezone: string;
	positionId: string;
	positionName: string;
	teamName: string;
};

/**
 * Open spots this person may take: positions they're on the roster for,
 * on teams with sign-up sheets (any open spot) or "open to the team" (a
 * spot someone gave up), in the next 8 weeks, on days they're free.
 */
export async function openSpotsFor(
	personId: string,
	now = new Date(),
): Promise<OpenSpot[]> {
	const me = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: personSelect,
	});
	if (!me || isProtectedMinor(me.birthdate, now)) return [];
	const positions = await db.teamPosition.findMany({
		where: {
			isActive: true,
			volunteers: { some: { personId } },
			defaultMinistry: {
				isActive: true,
				OR: [{ signupsOn: true }, { declineMode: "open_to_team" }],
			},
		},
		select: {
			id: true,
			name: true,
			defaultMinistry: {
				select: { name: true, declineMode: true, signupsOn: true },
			},
		},
	});
	if (!positions.length) return [];
	const plans = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			event: {
				deletedAt: null,
				startsAt: { gte: now, lte: new Date(now.getTime() + 56 * DAY) },
			},
		},
		orderBy: { event: { startsAt: "asc" } },
		select: {
			id: true,
			title: true,
			event: {
				select: { startsAt: true, campus: { select: { timezone: true } } },
			},
			assignments: {
				where: { teamPositionId: { in: positions.map((p) => p.id) } },
				select: { teamPositionId: true, status: true, personId: true },
			},
			needs: {
				where: { teamPositionId: { in: positions.map((p) => p.id) } },
				select: { teamPositionId: true, needed: true },
			},
		},
	});
	const out: OpenSpot[] = [];
	for (const plan of plans) {
		const needs = new Map(plan.needs.map((n) => [n.teamPositionId, n.needed]));
		const spots = positions.filter((pos) => {
			const t = pos.defaultMinistry;
			if (!t) return false;
			const here = plan.assignments.filter((x) => x.teamPositionId === pos.id);
			if (here.some((x) => x.personId === personId)) return false;
			return claimAllowed({
				signupsOn: t.signupsOn,
				declineMode: t.declineMode,
				open: openCount(
					neededFor(needs, pos.id),
					here.map((x) => x.status),
				),
				anyDeclined: here.some((x) => x.status === "declined"),
			});
		});
		if (!spots.length) continue;
		const [facts] = await candidateFacts(
			{
				planId: plan.id,
				startsAt: plan.event.startsAt,
				timezone: plan.event.campus.timezone,
			},
			[me],
			null,
			now,
		);
		if (!facts || facts.blockedOut || facts.servingThatDay) continue;
		for (const pos of spots) {
			out.push({
				planId: plan.id,
				planTitle: plan.title,
				startsAt: plan.event.startsAt,
				timezone: plan.event.campus.timezone,
				positionId: pos.id,
				positionName: pos.name,
				teamName: pos.defaultMinistry?.name ?? "",
			});
		}
	}
	return out;
}

/** Teammates the person can ask to cover their spot (replacement teams). */
export async function replacementChoices(
	assignmentId: string,
	personId: string,
	now = new Date(),
): Promise<{
	mode: DeclineMode;
	choices: { personId: string; name: string }[];
} | null> {
	const a = await db.servicePlanAssignment.findUnique({
		where: { id: assignmentId },
		select: spotSelect,
	});
	if (!a || a.personId !== personId) return null;
	const mode = teamMode(a.teamPosition);
	if (mode !== "replacement") return { mode, choices: [] };
	const all = await rosterCandidates(
		{
			planId: a.plan.id,
			startsAt: a.plan.event.startsAt,
			timezone: a.plan.event.campus.timezone,
		},
		a.teamPositionId,
		now,
	);
	return {
		mode,
		choices: all
			.filter((c) => eligibleForSpot(c, personId))
			.sort((x, y) => x.name.localeCompare(y.name))
			.map((c) => ({ personId: c.personId, name: c.name })),
	};
}
