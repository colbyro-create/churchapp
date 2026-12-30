// "You're scheduled" notices, sent by hand (docs/07 § 146, pastor Dec 30
// 2026). Scheduling someone in the leader app no longer sends anything; the
// spot shows "Not sent" until the mail button at the top of the matrix
// (everyone not sent or not answered yet in the weeks shown) or the small
// mail button beside a person sends it. Each send is an email + app
// notification asking them to accept or decline (grown-ups hear about a
// child's spot), with an optional note. Not a server action.

import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { scheduledLater } from "./notify";
import { shortName } from "./rules";

/** A second tap within this long doesn't send the same notice twice. */
export const RESEND_GAP_MS = 2 * 60_000;
export const NOTE_MAX = 500;
const MAX_PLANS = 60;

export type NoticeRow = {
	assignmentId: string;
	name: string;
	/** False for children the viewer may not see (shown as "A student"). */
	visible: boolean;
	positionName: string;
	teamName: string | null;
	planId: string;
	planTitle: string;
	startsAt: Date;
	timezone: string;
	/** Never sent (vs sent but not answered yet). */
	notSent: boolean;
};

/** Pure: who the top mail button goes to. */
export function needsNotice(a: {
	status: "unconfirmed" | "confirmed" | "declined";
	notifiedAt: Date | null;
}): boolean {
	// Only spots not sent yet. Once sent, waiting people are nudged with
	// Remind, not Send (pastor, Dec 30 2026).
	return a.status !== "declined" && a.notifiedAt === null;
}

/** Schedulers: every team. Team leaders: only the teams they lead. */
function scopeOf(user: AppUser): Set<string> | null {
	if (can(user, "serviceplan.assign")) return null;
	const led = new Set(user.ledTeamIds ?? []);
	if (led.size === 0) requirePermission(user, "serviceplan.assign");
	return led;
}

const noticeSelect = {
	id: true,
	status: true,
	notifiedAt: true,
	planId: true,
	person: {
		select: {
			firstName: true,
			nickname: true,
			lastName: true,
			birthdate: true,
		},
	},
	teamPosition: {
		select: {
			name: true,
			defaultMinistryId: true,
			defaultMinistry: { select: { name: true } },
		},
	},
	plan: {
		select: {
			title: true,
			event: {
				select: { startsAt: true, campus: { select: { timezone: true } } },
			},
		},
	},
} as const;

/**
 * Everyone in these plans who hasn't been sent their notice or hasn't
 * answered yet, for the "Send" page. Services already over are left out.
 */
export async function listNoticeTargets(
	user: AppUser,
	planIds: string[],
	now = new Date(),
	/** Just one team (members-app Leaders page, docs/07 § 153). */
	teamId?: string,
): Promise<NoticeRow[]> {
	let scope = scopeOf(user);
	if (teamId) {
		if (scope && !scope.has(teamId))
			requirePermission(user, "serviceplan.assign");
		scope = new Set([teamId]);
	}
	const ids = [...new Set(planIds)].slice(0, MAX_PLANS);
	if (!ids.length) return [];
	const seeMinors = can(user, "people.read_minors");
	const rows = await db.servicePlanAssignment.findMany({
		where: {
			planId: { in: ids },
			status: { not: "declined" },
			notifiedAt: null,
			person: { deletedAt: null },
			plan: {
				deletedAt: null,
				event: {
					deletedAt: null,
					startsAt: { gte: new Date(now.getTime() - 3 * 3600_000) },
				},
			},
			...(scope
				? { teamPosition: { defaultMinistryId: { in: [...scope] } } }
				: {}),
		},
		orderBy: [
			{ plan: { event: { startsAt: "asc" } } },
			{ teamPosition: { name: "asc" } },
		],
		select: noticeSelect,
	});
	return rows.filter(needsNotice).map((a) => {
		const visible = seeMinors || !isProtectedMinor(a.person.birthdate, now);
		return {
			assignmentId: a.id,
			name: visible
				? shortName(a.person.firstName, a.person.nickname, a.person.lastName)
				: "A student",
			visible,
			positionName: a.teamPosition.name,
			teamName: a.teamPosition.defaultMinistry?.name ?? null,
			planId: a.planId,
			planTitle: a.plan.title,
			startsAt: a.plan.event.startsAt,
			timezone: a.plan.event.campus.timezone,
			notSent: a.notifiedAt === null,
		};
	});
}

const sendSchema = z
	.object({
		planIds: z.array(z.string().min(1).max(64)).max(MAX_PLANS).optional(),
		assignmentId: z.string().min(1).max(64).optional(),
		teamId: z.string().min(1).max(64).optional(),
		note: z.string().trim().max(NOTE_MAX).optional(),
	})
	.refine((v) => v.planIds?.length || v.assignmentId, {
		message: "Nothing to send.",
	});

/**
 * Send notices: one person (the small mail button; sends even if they
 * already answered, as a fresh ask) or everyone not sent yet in
 * these plans (the big mail button). Claims each spot first so a double
 * tap never sends twice.
 */
export async function _sendScheduleNotices(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ sent: number; skipped: number }> {
	const v = sendSchema.parse(input);
	const scope = scopeOf(user);
	let ids: string[];
	if (v.assignmentId) {
		const a = await db.servicePlanAssignment.findFirst({
			where: {
				id: v.assignmentId,
				person: { deletedAt: null },
				plan: { deletedAt: null, event: { deletedAt: null } },
			},
			select: {
				id: true,
				status: true,
				teamPosition: { select: { defaultMinistryId: true } },
			},
		});
		if (!a) throw new NotFoundError("ServicePlanAssignment", v.assignmentId);
		if (
			scope &&
			!(
				a.teamPosition.defaultMinistryId &&
				scope.has(a.teamPosition.defaultMinistryId)
			)
		) {
			requirePermission(user, "serviceplan.assign");
		}
		if (a.status === "declined") {
			throw new ValidationError(
				"They said no to this one. Schedule them again to ask again.",
			);
		}
		ids = [a.id];
	} else {
		ids = (await listNoticeTargets(user, v.planIds ?? [], now, v.teamId)).map(
			(r) => r.assignmentId,
		);
	}
	const cut = new Date(now.getTime() - RESEND_GAP_MS);
	let sent = 0;
	for (const id of ids) {
		const claimed = await db.servicePlanAssignment.updateMany({
			where: {
				id,
				status: { not: "declined" },
				OR: [{ notifiedAt: null }, { notifiedAt: { lt: cut } }],
			},
			data: { notifiedAt: now, nudgedAt: now },
		});
		if (claimed.count === 0) continue;
		scheduledLater(id, v.note);
		sent += 1;
	}
	if (sent > 0) {
		await audit({
			actorUserId: user.id,
			action: "serviceplan.notices_sent",
			entityType: v.assignmentId ? "ServicePlanAssignment" : "ServicePlan",
			entityId: v.assignmentId ?? (v.planIds?.[0] as string),
			metadata: {
				sent,
				planIds: v.planIds ?? null,
				withNote: Boolean(v.note),
			},
		});
	}
	return { sent, skipped: ids.length - sent };
}

// ─── Nudge (docs/07 § 156) ──────────────────────────────────────────────────

/** One nudge per person per spot per day, so nobody gets piled on. */
export const NUDGE_GAP_MS = 20 * 3600 * 1000;
const MAX_NUDGE = 200;

/** Sent, still waiting, and not nudged in the last day. */
export function canNudge(
	a: {
		status: "unconfirmed" | "confirmed" | "declined";
		notified: boolean;
		nudgedAt: Date | null;
	},
	now = new Date(),
): boolean {
	return (
		a.status === "unconfirmed" &&
		a.notified &&
		(a.nudgedAt === null || a.nudgedAt.getTime() < now.getTime() - NUDGE_GAP_MS)
	);
}

const nudgeSchema = z.object({
	assignmentIds: z.array(z.string().min(1).max(64)).min(1).max(MAX_NUDGE),
});

/**
 * Nudge people who were sent their spot but haven't answered: the same
 * "you're scheduled — accept or decline?" message again. Schedulers any
 * team; team leaders only spots on teams they lead. Claims each spot first
 * so a double tap never sends twice.
 */
export async function _nudgeAssignments(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ nudged: number; skipped: number }> {
	const v = nudgeSchema.parse(input);
	const scope = scopeOf(user);
	const ids = [...new Set(v.assignmentIds)];
	const rows = await db.servicePlanAssignment.findMany({
		where: {
			id: { in: ids },
			person: { deletedAt: null },
			plan: { deletedAt: null, event: { deletedAt: null } },
		},
		select: {
			id: true,
			teamPosition: { select: { defaultMinistryId: true } },
		},
	});
	if (rows.length !== ids.length)
		throw new NotFoundError("ServicePlanAssignment", ids.join(","));
	if (
		scope &&
		rows.some(
			(r) =>
				!(
					r.teamPosition.defaultMinistryId &&
					scope.has(r.teamPosition.defaultMinistryId)
				),
		)
	)
		requirePermission(user, "serviceplan.assign");
	const cut = new Date(now.getTime() - NUDGE_GAP_MS);
	let nudged = 0;
	for (const id of ids) {
		const claimed = await db.servicePlanAssignment.updateMany({
			where: {
				id,
				status: "unconfirmed",
				notifiedAt: { not: null },
				OR: [{ nudgedAt: null }, { nudgedAt: { lt: cut } }],
			},
			data: { nudgedAt: now },
		});
		if (claimed.count === 0) continue;
		scheduledLater(id);
		nudged += 1;
	}
	if (nudged > 0)
		await audit({
			actorUserId: user.id,
			action: "serviceplan.nudged",
			entityType: "ServicePlanAssignment",
			entityId: ids[0] as string,
			metadata: { nudged, asked: ids.length },
		});
	return { nudged, skipped: ids.length - nudged };
}
