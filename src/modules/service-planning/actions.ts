// Service-planning writes.
//
// A "service" in MVP = one Event (event_type=service) + one ServicePlan.
// These are created, updated, and soft-deleted as a unit — all three actions
// touch both rows inside a single $transaction plus an audit row.
//
// Permission mapping (docs/04):
//   • _createService     → serviceplan.create (admin, planner)
//   • _updateService     → serviceplan.update (admin, planner)
//   • _softDeleteService → serviceplan.delete (admin only)

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { SERVICES_CALENDAR_ID } from "@/modules/calendar/constants";
import { copyItems } from "./plan-rules";
import {
	type CreateServiceInput,
	createServiceSchema,
	type SoftDeleteServiceInput,
	softDeleteServiceSchema,
	type UpdateServiceInput,
	updateServiceSchema,
} from "./schema";

// ─── Internal helpers ───────────────────────────────────────────────────────

export async function _createService(
	user: AppUser,
	input: unknown,
): Promise<{ planId: string }> {
	requirePermission(user, "serviceplan.create");
	const parsed: CreateServiceInput = createServiceSchema.parse(input);

	return db.$transaction(async (tx) => {
		const campus = await tx.campus.findUnique({
			where: { id: parsed.campusId },
			select: { id: true, timezone: true, isActive: true },
		});
		if (!campus?.isActive) {
			throw new ValidationError("Campus not found or inactive", [
				{ path: ["campusId"], message: "Campus not found or inactive" },
			]);
		}

		const startsAtUtc = fromCampusLocal(parsed.startsAt, campus.timezone);
		const endsAtUtc = parsed.endsAt
			? fromCampusLocal(parsed.endsAt, campus.timezone)
			: null;

		if (endsAtUtc && endsAtUtc <= startsAtUtc) {
			throw new ValidationError("End time must be after start time.", [
				{ path: ["endsAt"], message: "End time must be after start time." },
			]);
		}

		const type = parsed.serviceTypeId
			? await tx.serviceType.findFirst({
					where: { id: parsed.serviceTypeId, isActive: true },
					select: { id: true },
				})
			: null;
		if (parsed.serviceTypeId && !type) {
			throw new ValidationError("Pick a service type.", [
				{ path: ["serviceTypeId"], message: "Pick a service type." },
			]);
		}
		const template = parsed.templateId
			? await tx.planTemplate.findFirst({
					where: {
						id: parsed.templateId,
						serviceTypeId: parsed.serviceTypeId ?? "__none__",
					},
					select: {
						id: true,
						items: {
							select: {
								orderIndex: true,
								itemType: true,
								title: true,
								notes: true,
								durationSeconds: true,
							},
						},
						needs: {
							where: { teamPosition: { isActive: true } },
							select: { teamPositionId: true, needed: true },
						},
					},
				})
			: null;
		if (parsed.templateId && !template) {
			throw new ValidationError("That template isn't for this service type.", [
				{
					path: ["templateId"],
					message: "Pick a template for this service type.",
				},
			]);
		}

		// New services land on the Services calendar (docs/07 § 27).
		const servicesCal = await tx.calendar.findFirst({
			where: { OR: [{ id: SERVICES_CALENDAR_ID }, { name: "Services" }] },
			select: { id: true, isPublic: true },
		});
		// Public or Private from the Services calendar (docs/07 § 108).
		const servicePublic = servicesCal?.isPublic ?? false;

		const event = await tx.event.create({
			data: {
				name: parsed.name,
				eventType: "service",
				calendarId: servicesCal?.id ?? null,
				visibility: servicePublic ? "public" : "private",
				hideFromPublic: !servicePublic,
				campusId: parsed.campusId,
				location: parsed.location ?? null,
				startsAt: startsAtUtc,
				endsAt: endsAtUtc,
				createdByUserId: user.id,
			},
			select: { id: true },
		});

		const plan = await tx.servicePlan.create({
			data: {
				eventId: event.id,
				title: parsed.name,
				notes: parsed.notes ?? null,
				status: "draft",
				createdByUserId: user.id,
				serviceTypeId: type?.id ?? null,
				seriesTitle: parsed.seriesTitle || null,
				checkinsOn: parsed.checkinsOn ?? true,
			},
			select: { id: true },
		});

		if (template) {
			const items = copyItems(template.items);
			if (items.length) {
				await tx.servicePlanItem.createMany({
					data: items.map((i) => ({ ...i, planId: plan.id })),
				});
			}
			if (template.needs.length) {
				await tx.servicePlanNeed.createMany({
					data: template.needs.map((n) => ({ ...n, planId: plan.id })),
				});
			}
		}

		await audit(
			{
				actorUserId: user.id,
				action: "event.created",
				entityType: "Event",
				entityId: event.id,
				metadata: { eventType: "service", planId: plan.id },
			},
			tx,
		);
		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.created",
				entityType: "ServicePlan",
				entityId: plan.id,
				metadata: {
					eventId: event.id,
					campusId: parsed.campusId,
					templateId: template?.id ?? null,
				},
			},
			tx,
		);

		return { planId: plan.id };
	});
}

export async function _updateService(
	user: AppUser,
	input: unknown,
): Promise<{ planId: string }> {
	requirePermission(user, "serviceplan.update");
	const parsed: UpdateServiceInput = updateServiceSchema.parse(input);

	return db.$transaction(async (tx) => {
		const existing = await tx.servicePlan.findFirst({
			where: { id: parsed.id, deletedAt: null },
			select: {
				id: true,
				event: {
					select: {
						id: true,
						deletedAt: true,
						campus: { select: { timezone: true } },
					},
				},
			},
		});
		if (!existing || existing.event.deletedAt !== null) {
			throw new NotFoundError("ServicePlan", parsed.id);
		}

		if (parsed.serviceTypeId) {
			const t = await tx.serviceType.findUnique({
				where: { id: parsed.serviceTypeId },
				select: { id: true },
			});
			if (!t) throw new NotFoundError("ServiceType", parsed.serviceTypeId);
		}

		// Campus may have changed on the form. Validate the new campus exists
		// and is active. Use its timezone for the datetime parse.
		const campus = await tx.campus.findUnique({
			where: { id: parsed.campusId },
			select: { id: true, timezone: true, isActive: true },
		});
		if (!campus?.isActive) {
			throw new ValidationError("Campus not found or inactive", [
				{ path: ["campusId"], message: "Campus not found or inactive" },
			]);
		}

		const startsAtUtc = fromCampusLocal(parsed.startsAt, campus.timezone);
		const endsAtUtc = parsed.endsAt
			? fromCampusLocal(parsed.endsAt, campus.timezone)
			: null;
		if (endsAtUtc && endsAtUtc <= startsAtUtc) {
			throw new ValidationError("End time must be after start time.", [
				{ path: ["endsAt"], message: "End time must be after start time." },
			]);
		}

		await tx.event.update({
			where: { id: existing.event.id },
			data: {
				name: parsed.name,
				campusId: parsed.campusId,
				location: parsed.location ?? null,
				startsAt: startsAtUtc,
				endsAt: endsAtUtc,
			},
		});

		await tx.servicePlan.update({
			where: { id: parsed.id },
			data: {
				title: parsed.name,
				notes: parsed.notes ?? null,
				status: parsed.status,
				...(parsed.serviceTypeId !== undefined
					? { serviceTypeId: parsed.serviceTypeId }
					: {}),
				...(parsed.seriesTitle !== undefined
					? { seriesTitle: parsed.seriesTitle || null }
					: {}),
			},
		});

		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.updated",
				entityType: "ServicePlan",
				entityId: parsed.id,
				metadata: {
					eventId: existing.event.id,
					campusId: parsed.campusId,
					status: parsed.status,
				},
			},
			tx,
		);

		return { planId: parsed.id };
	});
}

export async function _softDeleteService(
	user: AppUser,
	input: unknown,
): Promise<{ planId: string }> {
	requirePermission(user, "serviceplan.delete");
	const parsed: SoftDeleteServiceInput = softDeleteServiceSchema.parse(input);

	return db.$transaction(async (tx) => {
		const existing = await tx.servicePlan.findFirst({
			where: { id: parsed.id, deletedAt: null },
			select: { id: true, event: { select: { id: true } } },
		});
		if (!existing) throw new NotFoundError("ServicePlan", parsed.id);

		const now = new Date();
		await tx.servicePlan.update({
			where: { id: parsed.id },
			data: { deletedAt: now },
		});
		await tx.event.update({
			where: { id: existing.event.id },
			data: { deletedAt: now },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.deleted",
				entityType: "ServicePlan",
				entityId: parsed.id,
				metadata: { eventId: existing.event.id },
			},
			tx,
		);

		return { planId: parsed.id };
	});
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

export async function createServiceFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const { planId } = await _createService(user, {
		name: stringField(formData, "name"),
		campusId: stringField(formData, "campusId"),
		location: optionalStringField(formData, "location"),
		startsAt: stringField(formData, "startsAt"),
		endsAt: optionalStringField(formData, "endsAt"),
		notes: optionalStringField(formData, "notes"),
		serviceTypeId: optionalStringField(formData, "serviceTypeId"),
		seriesTitle: optionalStringField(formData, "seriesTitle"),
		templateId: optionalStringField(formData, "templateId"),
	});
	revalidatePath("/services");
	redirect(`/services/${planId}`);
}

export async function updateServiceFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = stringField(formData, "id");
	await _updateService(user, {
		id,
		name: stringField(formData, "name"),
		campusId: stringField(formData, "campusId"),
		location: optionalStringField(formData, "location"),
		startsAt: stringField(formData, "startsAt"),
		endsAt: optionalStringField(formData, "endsAt"),
		notes: optionalStringField(formData, "notes"),
		...(formData.has("serviceTypeId")
			? { serviceTypeId: optionalStringField(formData, "serviceTypeId") }
			: {}),
		...(formData.has("seriesTitle")
			? { seriesTitle: optionalStringField(formData, "seriesTitle") }
			: {}),
		status: stringField(formData, "status") as
			| "draft"
			| "scheduled"
			| "completed",
	});
	revalidatePath("/services");
	revalidatePath(`/services/${id}`);
	redirect(`/services/${id}`);
}

export async function softDeleteServiceFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _softDeleteService(user, { id: stringField(formData, "id") });
	revalidatePath("/services");
	redirect("/services");
}
