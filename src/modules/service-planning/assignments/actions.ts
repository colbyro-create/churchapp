// Assignment writes.
//
// Permissions (docs/04):
//   • _assignPerson, _unassignPerson → serviceplan.assign (admin, planner)
//   • _respondToAssignment           → assignment.respond
//       · admin, planner   → always (role-unconditional in matrix)
//       · member           → resource-scoped on own assignment (isOwnAssignment)
//
// Upsert semantics: @@unique([planId, teamPositionId]) lets us model the
// "assigning twice at the same position replaces the previous person"
// behavior spelled out in docs/05 § 1.Service Planning.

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

	const result = await db.$transaction(async (tx) => {
		const [plan, position, person, priorAssignment] = await Promise.all([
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
					planId_teamPositionId: {
						planId: parsed.planId,
						teamPositionId: parsed.teamPositionId,
					},
				},
				select: { id: true, personId: true, status: true },
			}),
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

		const row = await tx.servicePlanAssignment.upsert({
			where: {
				planId_teamPositionId: {
					planId: parsed.planId,
					teamPositionId: parsed.teamPositionId,
				},
			},
			update: {
				personId: parsed.personId,
				// Replacing the person resets the response state.
				status: "unconfirmed",
				respondedAt: null,
				notes: null,
				reminderSentAt: null,
			},
			create: {
				planId: parsed.planId,
				teamPositionId: parsed.teamPositionId,
				personId: parsed.personId,
				status: "unconfirmed",
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: priorAssignment
					? "serviceplan.assignment_replaced"
					: "serviceplan.assignment_created",
				entityType: "ServicePlanAssignment",
				entityId: row.id,
				metadata: {
					planId: parsed.planId,
					teamPositionId: parsed.teamPositionId,
					personId: parsed.personId,
					replacedPersonId: priorAssignment?.personId ?? null,
				},
			},
			tx,
		);

		return {
			id: row.id,
			replaced: priorAssignment !== null,
			// Ask them (again) unless they were already waiting to reply.
			notify:
				priorAssignment?.personId !== parsed.personId ||
				priorAssignment.status !== "unconfirmed",
		};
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
