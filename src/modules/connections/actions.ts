// Connections (docs/07 § 79). Make one thing anywhere — a calendar event,
// a registration, a service plan or a check-in — then tie it to the others
// from its Connections tab.
//
// Who may do what:
// - registration ↔ calendar event, registration ↔ check-in:
//   registration.manage (the same as turning sign-ups on today).
// - check-in ↔ calendar event, new check-in for an event: attendance.manage.
// - a service plan for an event: serviceplan.create.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { _createCheckinEvent } from "@/modules/attendance/core";
import { getChurchPlace } from "@/modules/calendar/queries";
import { _createRegistration } from "@/modules/registrations/actions";
import { _createService } from "@/modules/service-planning/actions";
import { detachRegistration } from "./core";

const id = z.string().min(1).max(40);

function str(f: FormData, k: string): string {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
}

/** Only our own pages. */
function backTo(f: FormData, fallback: string): string {
	const b = str(f, "back");
	return b.startsWith("/") && !b.startsWith("//") ? b : fallback;
}

async function liveRegistrationOrThrow(registrationId: string) {
	const r = await db.registration.findFirst({
		where: {
			id: registrationId,
			deletedAt: null,
			OR: [{ eventId: null }, { event: { deletedAt: null } }],
		},
		select: {
			id: true,
			eventId: true,
			checkinEventId: true,
			groupEventId: true,
			name: true,
			location: true,
			startsAt: true,
			endsAt: true,
			allDay: true,
		},
	});
	if (!r) throw new NotFoundError("Registration", registrationId);
	return r;
}

async function liveEventOrThrow(eventId: string) {
	const e = await db.event.findFirst({
		where: { id: eventId, deletedAt: null },
		select: {
			id: true,
			name: true,
			recurrenceParentId: true,
			servicePlan: { select: { id: true } },
		},
	});
	if (!e) throw new NotFoundError("Event", eventId);
	return e;
}

// ─── Registration ↔ calendar event ─────────────────────────────────────────

export async function _connectEventRegistration(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const v = z.object({ eventId: id, registrationId: id }).parse(input);
	requirePermission(user, "registration.manage");
	const [e, r] = await Promise.all([
		liveEventOrThrow(v.eventId),
		liveRegistrationOrThrow(v.registrationId),
	]);
	if (r.eventId === e.id) return;
	// Once connected, a registration stays with its event: it can't be
	// picked again somewhere else until it's disconnected there.
	if (r.eventId) {
		throw new ConflictError(
			"That registration is already connected to another event. Disconnect it there first.",
		);
	}
	if (r.groupEventId) {
		throw new ConflictError(
			"That registration belongs to a group event. Put the group event on the calendar from its page instead.",
		);
	}
	await db.$transaction(async (tx) => {
		const taken = await tx.registration.findUnique({
			where: { eventId: e.id },
			select: { id: true, deletedAt: true },
		});
		if (taken && !taken.deletedAt) {
			throw new ConflictError(
				"That event already has a registration. Disconnect it first.",
			);
		}
		// One registration per event: a turned-off one lets go of it.
		if (taken) {
			await tx.registration.update({
				where: { id: taken.id },
				data: { eventId: null },
			});
		}
		await tx.registration.update({
			where: { id: r.id },
			data: { eventId: e.id },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.event_connected",
				entityType: "Registration",
				entityId: r.id,
				metadata: { eventId: e.id, event: e.name, from: r.eventId },
			},
			tx,
		);
	});
}

export async function _disconnectRegistrationEvent(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const v = z.object({ registrationId: id }).parse(input);
	requirePermission(user, "registration.manage");
	const r = await liveRegistrationOrThrow(v.registrationId);
	if (!r.eventId) return;
	await db.$transaction(async (tx) => {
		const { eventId } = await detachRegistration(tx, r.id);
		await audit(
			{
				actorUserId: user.id,
				action: "registration.event_disconnected",
				entityType: "Registration",
				entityId: r.id,
				metadata: { eventId },
			},
			tx,
		);
	});
}

// ─── Registration ↔ check-in ───────────────────────────────────────────────

export async function _connectRegistrationCheckin(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const v = z
		.object({ registrationId: id, checkinEventId: id.nullable() })
		.parse(input);
	requirePermission(user, "registration.manage");
	const r = await liveRegistrationOrThrow(v.registrationId);
	if (v.checkinEventId) {
		const c = await db.checkinEvent.findFirst({
			where: { id: v.checkinEventId, archivedAt: null },
			select: { id: true },
		});
		if (!c) throw new NotFoundError("Check-in", v.checkinEventId);
	}
	await db.registration.update({
		where: { id: r.id },
		data: { checkinEventId: v.checkinEventId },
	});
	await audit({
		actorUserId: user.id,
		action: v.checkinEventId
			? "registration.checkin_connected"
			: "registration.checkin_disconnected",
		entityType: "Registration",
		entityId: r.id,
		metadata: { checkinEventId: v.checkinEventId ?? r.checkinEventId },
	});
}

// ─── Check-in ↔ calendar event ─────────────────────────────────────────────

/** The check-in follows the event (the first date of a repeating one). */
export async function _connectCheckinEvent(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const v = z
		.object({ checkinEventId: id, eventId: id.nullable() })
		.parse(input);
	requirePermission(user, "attendance.manage");
	const c = await db.checkinEvent.findUnique({
		where: { id: v.checkinEventId },
		select: { id: true, calendarEventId: true },
	});
	if (!c) throw new NotFoundError("Check-in", v.checkinEventId);
	let root: string | null = null;
	if (v.eventId) {
		const e = await liveEventOrThrow(v.eventId);
		if (e.servicePlan) {
			throw new ValidationError(
				"Services connect to check-ins by service type. Pick the service type in the check-in's Settings.",
			);
		}
		root = e.recurrenceParentId ?? e.id;
	}
	await db.checkinEvent.update({
		where: { id: c.id },
		data: root
			? { calendarEventId: root, serviceTypeId: null }
			: { calendarEventId: null },
	});
	await audit({
		actorUserId: user.id,
		action: "attendance.event_linked",
		entityType: "checkin_event",
		entityId: c.id,
		metadata: { calendarEventId: root, from: c.calendarEventId },
	});
}

/** A new check-in that follows this calendar event. */
export async function _createCheckinForEvent(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const v = z.object({ eventId: id }).parse(input);
	requirePermission(user, "attendance.manage");
	const e = await liveEventOrThrow(v.eventId);
	if (e.servicePlan) {
		throw new ValidationError("Services connect to check-ins by service type.");
	}
	return _createCheckinEvent(user, {
		name: e.name.slice(0, 120),
		description: "",
		link: "calendar",
		calendarEventId: e.recurrenceParentId ?? e.id,
		defaultTime: "",
	});
}

// ─── Calendar event → service plan ─────────────────────────────────────────

/** Plan this calendar event in Services (order of service, teams). */
export async function _makePlanForEvent(
	user: AppUser,
	input: unknown,
): Promise<{ planId: string }> {
	const v = z
		.object({ eventId: id, serviceTypeId: id.optional() })
		.parse(input);
	requirePermission(user, "serviceplan.create");
	const e = await liveEventOrThrow(v.eventId);
	if (e.servicePlan) return { planId: e.servicePlan.id };
	const type = v.serviceTypeId
		? await db.serviceType.findFirst({
				where: { id: v.serviceTypeId, isActive: true },
				select: { id: true },
			})
		: null;
	if (v.serviceTypeId && !type) {
		throw new ValidationError("Pick a service type.");
	}
	return db.$transaction(async (tx) => {
		const plan = await tx.servicePlan.create({
			data: {
				eventId: e.id,
				title: e.name,
				serviceTypeId: type?.id ?? null,
				createdByUserId: user.id,
			},
			select: { id: true },
		});
		await tx.event.update({
			where: { id: e.id },
			data: { eventType: "service" },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.created",
				entityType: "ServicePlan",
				entityId: plan.id,
				metadata: { fromEvent: e.id, name: e.name },
			},
			tx,
		);
		return { planId: plan.id };
	});
}

/**
 * Plan a registration in Services (docs/07 § 113): makes a service plan
 * (which is also a calendar event) on the registration's own date and
 * connects the two, so serve teams can be scheduled for it.
 */
export async function _makePlanForRegistration(
	user: AppUser,
	input: unknown,
): Promise<{ planId: string }> {
	const v = z
		.object({ registrationId: id, serviceTypeId: id.optional() })
		.parse(input);
	requirePermission(user, "registration.manage");
	requirePermission(user, "serviceplan.create");
	const r = await liveRegistrationOrThrow(v.registrationId);
	if (r.eventId) {
		const e = await liveEventOrThrow(r.eventId);
		return _makePlanForEvent(user, {
			eventId: e.id,
			serviceTypeId: v.serviceTypeId,
		});
	}
	if (r.groupEventId) {
		throw new ConflictError(
			"This registration belongs to a group event. Put the group event on the calendar first.",
		);
	}
	if (!r.startsAt) {
		throw new ValidationError(
			"Give the registration a date first (Its own dates, below).",
		);
	}
	const { campusId, timezone } = await getChurchPlace();
	const local = (d: Date) =>
		formatInCampusTz(d, timezone, "inputDatetimeLocal");
	const { planId } = await _createService(user, {
		name: r.name?.trim() || "Registration event",
		campusId,
		location: r.location,
		startsAt: local(r.startsAt),
		endsAt: r.endsAt ? local(r.endsAt) : null,
		notes: null,
		serviceTypeId: v.serviceTypeId ?? null,
		// Not a Sunday service: keep it out of headcounts unless turned on.
		checkinsOn: false,
	});
	const plan = await db.servicePlan.findUniqueOrThrow({
		where: { id: planId },
		select: { eventId: true },
	});
	await _connectEventRegistration(user, {
		eventId: plan.eventId,
		registrationId: r.id,
	});
	return { planId };
}

// ─── Form actions ──────────────────────────────────────────────────────────

function done(back: string) {
	revalidatePath("/registrations");
	revalidatePath("/calendar");
	revalidatePath("/checkins");
	revalidatePath("/services");
	redirect(back);
}

/** Back with a friendly ?msg= when it can't be done (taken, no date…). */
function withMsg(to: string, err: unknown): string {
	if (!(err instanceof ValidationError || err instanceof ConflictError)) {
		throw err;
	}
	return `${to}${to.includes("?") ? "&" : "?"}msg=${encodeURIComponent(err.message)}`;
}

export async function connectEventRegistrationFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	const eventId = str(formData, "eventId");
	let to = backTo(formData, `/registrations/${registrationId}/connections`);
	try {
		await _connectEventRegistration(user, { eventId, registrationId });
	} catch (err) {
		to = withMsg(to, err);
	}
	done(to);
}

export async function disconnectRegistrationEventFormAction(
	formData: FormData,
) {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	await _disconnectRegistrationEvent(user, { registrationId });
	done(backTo(formData, `/registrations/${registrationId}/connections`));
}

/** From an event's Connections: a new registration for it. */
export async function newRegistrationForEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const { id } = await _createRegistration(user, {
		eventId: str(formData, "eventId"),
	});
	done(`/registrations/${id}/configuration?new=1`);
}

export async function connectRegistrationCheckinFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	await _connectRegistrationCheckin(user, {
		registrationId,
		checkinEventId: str(formData, "checkinEventId") || null,
	});
	done(backTo(formData, `/registrations/${registrationId}/connections`));
}

export async function connectCheckinEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const checkinEventId = str(formData, "checkinEventId");
	await _connectCheckinEvent(user, {
		checkinEventId,
		eventId: str(formData, "eventId") || null,
	});
	done(backTo(formData, `/checkins/${checkinEventId}/connections`));
}

export async function newCheckinForEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const { id: checkinId } = await _createCheckinForEvent(user, {
		eventId: str(formData, "eventId"),
	});
	done(`/checkins/${checkinId}/settings`);
}

export async function makePlanForRegistrationFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	const fallback = `/registrations/${registrationId}/connections`;
	let to = backTo(formData, fallback);
	try {
		await _makePlanForRegistration(user, {
			registrationId,
			serviceTypeId: str(formData, "serviceTypeId") || undefined,
		});
	} catch (err) {
		to = withMsg(to, err);
	}
	done(to);
}

export async function makePlanForEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const { planId } = await _makePlanForEvent(user, {
		eventId: str(formData, "eventId"),
		serviceTypeId: str(formData, "serviceTypeId") || undefined,
	});
	done(`/services/${planId}`);
}
