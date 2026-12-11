// Assignment writes.
//
// Permissions (docs/04):
//   • _assignPerson, _unassignPerson → serviceplan.assign (admin, planner)
//   • _respondToAssignment           → assignment.respond
//       · admin, planner   → always (role-unconditional in matrix)
//       · member           → resource-scoped on own assignment (isOwnAssignment)
//
// Several people may hold a position (docs/07 § 59). Scheduling adds a
// person; passing `replaceId` swaps them in for that spot instead (used to
// replace someone who declined).

"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { handleDecline } from "@/modules/scheduling/coverage";
import { scheduledLater } from "@/modules/scheduling/notify";
import {
	type AssignPersonInput,
	assignPersonSchema,
	type RespondToAssignmentInput,
	respondToAssignmentSchema,
	type UnassignPersonInput,
	unassignPersonSchema,
} from "./schema";

// ─── Internal helpers ───────────────────────────────────────────────────────

export async function _assignPerson(
	user: AppUser,
	input: unknown,
): Promise<{ id: string; replaced: boolean }> {
	requirePermission(user, "serviceplan.assign");
	const parsed: AssignPersonInput = assignPersonSchema.parse(input);
	const spot = { planId: parsed.planId, teamPositionId: parsed.teamPositionId };

	const result = await db.$transaction(async (tx) => {
		const [plan, position, person, existing, replacing] = await Promise.all([
			tx.servicePlan.findFirst({
				where: { id: parsed.planId, deletedAt: null },
				select: { id: true },
			}),
			tx.teamPosition.findFirst({
				where: { id: parsed.teamPositionId, isActive: true },
				select: { id: true },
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
			(isProtectedMinor(person.birthdate, new Date()) &&
				!can(user, "people.read_minors"))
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

		const fresh = {
			status: "unconfirmed" as const,
			respondedAt: null,
			notes: null,
			reminderSentAt: null,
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
				actorUserId: user.id,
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
	if (result.notify) scheduledLater(result.id);
	return { id: result.id, replaced: result.replaced };
}

export async function _unassignPerson(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "serviceplan.assign");
	const parsed: UnassignPersonInput = unassignPersonSchema.parse(input);

	return db.$transaction(async (tx) => {
		const existing = await tx.servicePlanAssignment.findFirst({
			where: { id: parsed.id },
			select: {
				id: true,
				planId: true,
				teamPositionId: true,
				personId: true,
			},
		});
		if (!existing) throw new NotFoundError("ServicePlanAssignment", parsed.id);

		await tx.servicePlanAssignment.delete({ where: { id: parsed.id } });

		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.assignment_deleted",
				entityType: "ServicePlanAssignment",
				entityId: parsed.id,
				metadata: {
					planId: existing.planId,
					teamPositionId: existing.teamPositionId,
					personId: existing.personId,
				},
			},
			tx,
		);

		return { id: parsed.id };
	});
}

export async function _respondToAssignment(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const parsed: RespondToAssignmentInput =
		respondToAssignmentSchema.parse(input);

	// Load first so the resource-scoped permission (isOwnAssignment) has the
	// personId available. Also serves as the NotFound check.
	const existing = await db.servicePlanAssignment.findFirst({
		where: { id: parsed.assignmentId },
		select: { id: true, planId: true, personId: true, status: true },
	});
	if (!existing) {
		throw new NotFoundError("ServicePlanAssignment", parsed.assignmentId);
	}

	requirePermission(user, "assignment.respond", {
		personId: existing.personId,
	});

	const updated = await db.$transaction(async (tx) => {
		const row = await tx.servicePlanAssignment.update({
			where: { id: parsed.assignmentId },
			data: {
				status: parsed.response,
				respondedAt: new Date(),
				notes: parsed.notes ?? null,
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action:
					parsed.response === "confirmed"
						? "serviceplan.assignment_confirmed"
						: "serviceplan.assignment_declined",
				entityType: "ServicePlanAssignment",
				entityId: row.id,
				metadata: {
					planId: existing.planId,
					personId: existing.personId,
				},
			},
			tx,
		);

		return row;
	});
	// Follow the team's "can't serve" setting and tell the schedulers
	// (docs/07 § 48).
	if (parsed.response === "declined" && existing.status !== "declined") {
		await handleDecline(updated.id, user.id);
	}
	return updated;
}

// ─── Server action wrappers ─────────────────────────────────────────────────

function stringField(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function optionalStringField(formData: FormData, name: string): string | null {
	const v = formData.get(name);
	return typeof v === "string" && v.length > 0 ? v : null;
}

export async function assignPersonFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const planId = stringField(formData, "planId");
	await _assignPerson(user, {
		planId,
		teamPositionId: stringField(formData, "teamPositionId"),
		personId: stringField(formData, "personId"),
		replaceId: optionalStringField(formData, "replaceId"),
	});
	revalidatePath(`/services/${planId}`);
}

export async function unassignPersonFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const planId = stringField(formData, "planId");
	await _unassignPerson(user, { id: stringField(formData, "id") });
	revalidatePath(`/services/${planId}`);
}

export async function respondToAssignmentFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const planId = stringField(formData, "planId");
	await _respondToAssignment(user, {
		assignmentId: stringField(formData, "assignmentId"),
		response: stringField(formData, "response"),
		notes: optionalStringField(formData, "notes"),
	});
	// Revalidate both the plan detail and home (member's "my assignments").
	if (planId) revalidatePath(`/services/${planId}`);
	revalidatePath("/");
	revalidatePath("/my");
}
