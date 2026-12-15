// First-time welcome in the members app (docs/07 § 104): reads + the
// internal "finish" step. The form action lives in welcome-actions.ts.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

/** Show the welcome card: linked to a record and not finished or skipped. */
export async function needsWelcome(user: AppUser): Promise<boolean> {
	if (!user.personId) return false;
	const row = await db.user.findUnique({
		where: { id: user.id },
		select: { welcomedAt: true },
	});
	return row !== null && row.welcomedAt === null;
}

/** Whether this account has app alerts on for any device. */
export async function hasAlertsOn(user: AppUser): Promise<boolean> {
	return (await db.pushSubscription.count({ where: { userId: user.id } })) > 0;
}

/** Finish (or skip) the welcome — your own account only. */
export async function _finishWelcome(
	user: AppUser,
	now = new Date(),
): Promise<void> {
	requirePermission(user, "account.welcome");
	await db.user.updateMany({
		where: { id: user.id, welcomedAt: null },
		data: { welcomedAt: now },
	});
}
