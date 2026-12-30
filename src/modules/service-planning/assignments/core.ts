// Scheduling one person into a spot (docs/07 §§ 47, 59, 63). Shared by
// schedulers (_assignPerson) and team leaders (_leadAssign); callers check
// permission first. Not a server action.

import "server-only";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { scheduledLater } from "@/modules/scheduling/notify";
import type { AssignPersonInput } from "./schema";

export async function assignSpot(
	actorUserId: string,
	parsed: AssignPersonInput,
	canMinors: boolean,
	/**
	 * Send the "you're scheduled" notice now. Off in the leader app: the
	 * spot shows "Not sent" until a mail button sends it (docs/07 § 146).
	 * On for team leaders scheduling from the members app.
	 */
	opts: { sendNow: boolean } = { sendNow: false },
): Promise<{ id: string; replaced: boolean }> {
	const spot = { planId: parsed.planId, teamPositionId: parsed.teamPositionId };

	const result = await db.$transaction(async (tx) => {
		const [plan, position, person, existing, replacing] = await Promise.all([
			tx.servicePlan.findFirst({
				where: { id: parsed.planId, deletedAt: null },
				select: { id: true },
			}),
			tx.teamPosition.findFirst({
				where: { id: parsed.teamPositionId, isActive: true },
				select: {
					id: true,
					defaultMinistry: { select: { autoConfirm: true } },
				},
			}),
			tx.person.findFirst({
				where: { id: parsed.personId, deletedAt: null },
				select: { id: true, birthdate: true },
			}),
			tx.servicePlanAssignment.findUnique({
				where: {
					planId_teamPositionId_personId: {
						...spot,
						personId: parsed.personId,
					},
				},
				select: { id: true, status: true },
			}),
			parsed.replaceId
				? tx.servicePlanAssignment.findFirst({
						where: { id: parsed.replaceId, ...spot },
						select: { id: true, personId: true, status: true },
					})
				: Promise.resolve(null),
		]);

		if (!plan) throw new NotFoundError("ServicePlan", parsed.planId);
		if (!position) {
			throw new ValidationError("Team position not found or inactive", [
				{
					path: ["teamPositionId"],
					message: "Team position not found or inactive",
				},
			]);
		}
		// Children (18 and under) only for those who may see them.
		if (
			!person ||
			(isProtectedMinor(person.birthdate, new Date()) && !canMinors)
		) {
			throw new ValidationError("Person not found", [
				{ path: ["personId"], message: "Person not found" },
			]);
		}
		if (parsed.replaceId && !replacing) {
			throw new NotFoundError("ServicePlanAssignment", parsed.replaceId);
		}
		// Already scheduled here and hasn't declined: nothing to do.
		if (existing && existing.status !== "declined") {
			return { id: existing.id, replaced: false, notify: false };
		}

		// Teams can start spots as Confirmed (docs/07 § 63); respondedAt stays
		// empty so the person gets a heads-up instead of a question.
		const fresh = {
			status: position.defaultMinistry?.autoConfirm
				? ("confirmed" as const)
				: ("unconfirmed" as const),
			respondedAt: null,
			notes: null,
			reminderSentAt: null,
			notifiedAt: null,
		};
		let id: string;
		let replacedPersonId: string | null = null;
		if (replacing && replacing.personId !== parsed.personId) {
			// Swap someone in for this spot; drop their old declined row.
			if (existing) {
				await tx.servicePlanAssignment.delete({ where: { id: existing.id } });
			}
			await tx.servicePlanAssignment.update({
				where: { id: replacing.id },
				data: { personId: parsed.personId, ...fresh },
			});
			id = replacing.id;
			replacedPersonId = replacing.personId;
		} else if (existing) {
			// They declined before; ask again.
			await tx.servicePlanAssignment.update({
				where: { id: existing.id },
				data: fresh,
			});
			id = existing.id;
		} else {
			id = (
				await tx.servicePlanAssignment.create({
					data: { ...spot, personId: parsed.personId, ...fresh },
					select: { id: true },
				})
			).id;
		}

		await audit(
			{
				actorUserId,
				action: replacedPersonId
					? "serviceplan.assignment_replaced"
					: "serviceplan.assignment_created",
				entityType: "ServicePlanAssignment",
				entityId: id,
				metadata: {
					...spot,
					personId: parsed.personId,
					replacedPersonId,
				},
			},
			tx,
		);

		return { id, replaced: replacedPersonId !== null, notify: true };
	});
	if (result.notify && opts.sendNow) scheduledLater(result.id);
	return { id: result.id, replaced: result.replaced };
}
