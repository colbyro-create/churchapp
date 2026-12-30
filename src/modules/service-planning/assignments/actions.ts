// Assignment writes.
//
// Permissions (docs/04):
//   • _assignPerson, _unassignPerson → serviceplan.assign, or a leader of the
//     position's team (roster adults only, via _leadAssign — docs/07 § 95)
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
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { handleDecline } from "@/modules/scheduling/coverage";
import { acceptAlertLater } from "@/modules/scheduling/notify";
import { _leadAssign, _leadUnassign } from "@/modules/scheduling/team-actions";
import { assignSpot } from "./core";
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
	const parsed: AssignPersonInput = assignPersonSchema.parse(input);
	if (!can(user, "serviceplan.assign")) {
		if (!user.ledTeamIds?.length) requirePermission(user, "serviceplan.assign");
		// Team leaders: own team, roster adults only (docs/07 § 95).
		const r = await _leadAssign(user, parsed, { sendNow: false });
		if (parsed.replaceId) await _leadUnassign(user, { id: parsed.replaceId });
		return r;
	}
	return assignSpot(user.id, parsed, can(user, "people.read_minors"));
}

export async function _unassignPerson(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const parsed: UnassignPersonInput = unassignPersonSchema.parse(input);
	if (!can(user, "serviceplan.assign")) {
		if (!user.ledTeamIds?.length) requirePermission(user, "serviceplan.assign");
		return _leadUnassign(user, parsed);
	}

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
	// Teams can ask to hear accepts too (docs/07 § 63).
	if (parsed.response === "confirmed" && existing.status !== "confirmed") {
		acceptAlertLater(updated.id);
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
