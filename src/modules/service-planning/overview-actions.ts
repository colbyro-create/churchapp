// Services Overview "Remind" (docs/07 § 93): nudge everyone on one plan
// who hasn't answered yet. Same email + app alert as being scheduled.
// Perm: serviceplan.assign. Each spot at most once a day (nudged_at).

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { scheduledLater } from "@/modules/scheduling/notify";

const remindSchema = z.object({ planId: z.string().min(1).max(64) });

/** Once a day per spot. */
const NUDGE_GAP_MS = 20 * 3600 * 1000;

export async function _remindWaiting(
	user: AppUser,
	input: z.input<typeof remindSchema>,
	now = new Date(),
): Promise<{ reminded: number; skipped: number }> {
	const { planId } = remindSchema.parse(input);
	requirePermission(user, "serviceplan.assign");
	const plan = await db.servicePlan.findFirst({
		where: { id: planId, deletedAt: null, event: { deletedAt: null } },
		select: { id: true },
	});
	if (!plan) throw new NotFoundError("Service not found.");
	const waiting = await db.servicePlanAssignment.findMany({
		where: {
			planId,
			status: "unconfirmed",
			// Not sent yet = not asked yet; Send handles those (§ 146).
			notifiedAt: { not: null },
			person: { deletedAt: null },
		},
		select: { id: true, nudgedAt: true },
	});
	const cut = new Date(now.getTime() - NUDGE_GAP_MS);
	let reminded = 0;
	for (const a of waiting) {
		// Claim first so a double tap never sends twice.
		const claimed = await db.servicePlanAssignment.updateMany({
			where: {
				id: a.id,
				status: "unconfirmed",
				OR: [{ nudgedAt: null }, { nudgedAt: { lt: cut } }],
			},
			data: { nudgedAt: now },
		});
		if (claimed.count === 0) continue;
		scheduledLater(a.id);
		reminded += 1;
	}
	if (reminded > 0)
		await audit({
			actorUserId: user.id,
			action: "plan.reminded",
			entityType: "ServicePlan",
			entityId: planId,
			metadata: { reminded },
		});
	return { reminded, skipped: waiting.length - reminded };
}

export async function remindWaitingFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const planId = String(formData.get("planId") ?? "");
	let to = "/services";
	try {
		const { reminded, skipped } = await _remindWaiting(user, { planId });
		const done =
			reminded === 0
				? "Everyone waiting was already reminded today."
				: `Reminded ${reminded} ${reminded === 1 ? "person" : "people"}.${skipped ? ` ${skipped} already reminded today.` : ""}`;
		to = `/services?done=${encodeURIComponent(done)}`;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		to = `/services?msg=${encodeURIComponent(e.error.message)}`;
	}
	revalidatePath("/services");
	redirect(to);
}
