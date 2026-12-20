// Connect a group event (docs/07 § 112): put it on the church calendar, add
// a registration, add a check-in. Each part needs the same permission as
// doing it anywhere else, plus a way into the group:
// - calendar: group.lead (its leaders, or group.edit) + event.create;
//   taking it off: group.lead + event.delete.
// - registration: registration.manage + can see the group.
// - check-in: attendance.manage + can see the group.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
} from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { _createCheckinEvent } from "@/modules/attendance/core";
import { _createEvent } from "@/modules/calendar/actions";
import { getChurchPlace } from "@/modules/calendar/queries";
import { detachRegistration } from "@/modules/connections/core";
import { eventAccess } from "./event-access";
import {
	churchTime,
	ensureGroupCheckinSession,
	tieToCalendar,
} from "./event-links";
import { loadGroupResource } from "./queries";

const id = z.string().min(1).max(40);

async function loadEvent(eventId: string) {
	const e = await db.groupEvent.findFirst({
		where: { id: eventId, deletedAt: null, group: { deletedAt: null } },
		select: {
			id: true,
			groupId: true,
			name: true,
			description: true,
			location: true,
			startsAt: true,
			endsAt: true,
			calendarEventId: true,
			calendarEvent: { select: { id: true, deletedAt: true } },
		},
	});
	if (!e) throw new NotFoundError("GroupEvent", eventId);
	const loaded = await loadGroupResource(e.groupId);
	if (!loaded) throw new NotFoundError("Group", e.groupId);
	const calendarEventId =
		e.calendarEvent && !e.calendarEvent.deletedAt ? e.calendarEventId : null;
	return { e: { ...e, calendarEventId }, ...loaded };
}

/** Leads the group (calendar) or at least sees it (registration, check-in). */
async function needGroup(
	user: AppUser,
	resource: Awaited<ReturnType<typeof loadEvent>>["resource"],
	lead: boolean,
) {
	if (lead) {
		requirePermission(user, "group.lead", resource);
		return;
	}
	const access = await eventAccess(user, resource);
	if (!access.lead && !access.see) {
		throw new ForbiddenError("You can't see this group.");
	}
}

// ─── Calendar ──────────────────────────────────────────────────────────────

export async function _putGroupEventOnCalendar(
	user: AppUser,
	input: unknown,
): Promise<{ calendarEventId: string }> {
	const v = z.object({ eventId: id, calendarId: id }).parse(input);
	requirePermission(user, "event.create");
	const { e, resource, group } = await loadEvent(v.eventId);
	await needGroup(user, resource, true);
	if (e.calendarEventId) {
		throw new ConflictError("It's already on the church calendar.");
	}
	const { timezone } = await getChurchPlace();
	const at = (d: Date) => formatInCampusTz(d, timezone, "inputDatetimeLocal");
	const start = at(e.startsAt);
	const end = at(e.endsAt);
	const { id: calendarEventId } = await _createEvent(user, {
		name: e.name,
		calendarId: v.calendarId,
		allDay: false,
		startDate: start.slice(0, 10),
		startTime: start.slice(11, 16),
		endDate: end.slice(0, 10),
		endTime: end.slice(11, 16),
		location: e.location ?? "",
		description: e.description ?? "",
		repeat: "none",
	});
	await db.$transaction(async (tx) => {
		await tx.groupEvent.update({
			where: { id: e.id },
			data: { calendarEventId },
		});
		await tieToCalendar(tx, e.id, calendarEventId, e.startsAt);
		await audit(
			{
				actorUserId: user.id,
				action: "group.event_on_calendar",
				entityType: "Group",
				entityId: group.id,
				metadata: { eventId: e.id, calendarEventId, name: e.name },
			},
			tx,
		);
	});
	return { calendarEventId };
}

/** Off the calendar: the calendar event goes; the group event stays. */
export async function _takeGroupEventOffCalendar(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const v = z.object({ eventId: id }).parse(input);
	requirePermission(user, "event.delete");
	const { e, resource, group } = await loadEvent(v.eventId);
	await needGroup(user, resource, true);
	if (!e.calendarEventId) return;
	const calendarEventId = e.calendarEventId;
	await db.$transaction(async (tx) => {
		const reg = await tx.registration.findUnique({
			where: { eventId: calendarEventId },
			select: { id: true },
		});
		if (reg) await detachRegistration(tx, reg.id);
		await tx.checkinEvent.updateMany({
			where: { groupEventId: e.id, calendarEventId },
			data: { calendarEventId: null },
		});
		await tx.checkinSession.updateMany({
			where: { eventId: calendarEventId },
			data: { eventId: null },
		});
		await tx.groupEvent.update({
			where: { id: e.id },
			data: { calendarEventId: null },
		});
		await tx.event.update({
			where: { id: calendarEventId },
			data: { deletedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.event_off_calendar",
				entityType: "Group",
				entityId: group.id,
				metadata: { eventId: e.id, calendarEventId, name: e.name },
			},
			tx,
		);
	});
}

// ─── Registration ──────────────────────────────────────────────────────────

/** A new registration (a draft) for this group event, or the one it has. */
export async function _newRegistrationForGroupEvent(
	user: AppUser,
	input: unknown,
): Promise<{ registrationId: string }> {
	const v = z.object({ eventId: id }).parse(input);
	requirePermission(user, "registration.manage");
	const { e, resource } = await loadEvent(v.eventId);
	await needGroup(user, resource, false);
	return db.$transaction(async (tx) => {
		const has = await tx.registration.findUnique({
			where: { groupEventId: e.id },
			select: { id: true, deletedAt: true },
		});
		if (has && !has.deletedAt) return { registrationId: has.id };
		if (has) {
			await tx.registration.update({
				where: { id: has.id },
				data: { groupEventId: null },
			});
		}
		// Tied to the calendar event too, when it has no registration yet.
		const calTaken = e.calendarEventId
			? await tx.registration.findUnique({
					where: { eventId: e.calendarEventId },
					select: { id: true },
				})
			: null;
		const r = await tx.registration.create({
			data: {
				groupEventId: e.id,
				eventId: e.calendarEventId && !calTaken ? e.calendarEventId : null,
				name: e.name,
				description: e.description,
				location: e.location,
				startsAt: e.startsAt,
				endsAt: e.endsAt,
				allDay: false,
				createdByUserId: user.id,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.created",
				entityType: "Registration",
				entityId: r.id,
				metadata: { name: e.name, groupEventId: e.id },
			},
			tx,
		);
		return { registrationId: r.id };
	});
}

/** Tie a registration you already made to this group event. */
export async function _connectRegistrationToGroupEvent(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const v = z.object({ eventId: id, registrationId: id }).parse(input);
	requirePermission(user, "registration.manage");
	const { e, resource } = await loadEvent(v.eventId);
	await needGroup(user, resource, false);
	await db.$transaction(async (tx) => {
		const r = await tx.registration.findFirst({
			where: { id: v.registrationId, deletedAt: null, archivedAt: null },
			select: { id: true, groupEventId: true, eventId: true },
		});
		if (!r) throw new NotFoundError("Registration", v.registrationId);
		if (r.groupEventId === e.id) return;
		// Once connected, a registration can't be picked again elsewhere.
		if (r.groupEventId || (r.eventId && r.eventId !== e.calendarEventId)) {
			throw new ConflictError(
				"That registration is already connected to something else. Disconnect it there first.",
			);
		}
		const taken = await tx.registration.findUnique({
			where: { groupEventId: e.id },
			select: { id: true, deletedAt: true },
		});
		if (taken && !taken.deletedAt) {
			throw new ConflictError(
				"This group event already has a registration. Disconnect it first.",
			);
		}
		if (taken) {
			await tx.registration.update({
				where: { id: taken.id },
				data: { groupEventId: null },
			});
		}
		await tx.registration.update({
			where: { id: r.id },
			data: { groupEventId: e.id },
		});
		if (e.calendarEventId) {
			await tieToCalendar(tx, e.id, e.calendarEventId, e.startsAt);
		}
		await audit(
			{
				actorUserId: user.id,
				action: "registration.group_event_connected",
				entityType: "Registration",
				entityId: r.id,
				metadata: { groupEventId: e.id, from: r.groupEventId },
			},
			tx,
		);
	});
}

/** Let the registration go; it carries on by itself. */
export async function _disconnectGroupEventRegistration(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const v = z.object({ eventId: id }).parse(input);
	requirePermission(user, "registration.manage");
	const { e, resource } = await loadEvent(v.eventId);
	await needGroup(user, resource, false);
	const r = await db.registration.findUnique({
		where: { groupEventId: e.id },
		select: { id: true },
	});
	if (!r) return;
	await db.$transaction(async (tx) => {
		await tx.registration.update({
			where: { id: r.id },
			data: { groupEventId: null },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.group_event_disconnected",
				entityType: "Registration",
				entityId: r.id,
				metadata: { groupEventId: e.id },
			},
			tx,
		);
	});
}

// ─── Check-in ──────────────────────────────────────────────────────────────

/** A new check-in for this group event (follows its calendar event, if any). */
export async function _newCheckinForGroupEvent(
	user: AppUser,
	input: unknown,
): Promise<{ checkinEventId: string }> {
	const v = z.object({ eventId: id }).parse(input);
	requirePermission(user, "attendance.manage");
	const { e, resource } = await loadEvent(v.eventId);
	await needGroup(user, resource, false);
	const { timezone } = await getChurchPlace();
	const { id: checkinEventId } = await _createCheckinEvent(user, {
		name: e.name.slice(0, 80),
		description: "",
		link: e.calendarEventId ? "calendar" : "none",
		calendarEventId: e.calendarEventId ?? undefined,
		defaultTime: churchTime(e.startsAt, timezone),
	});
	await db.$transaction(async (tx) => {
		await tx.checkinEvent.update({
			where: { id: checkinEventId },
			data: { groupEventId: e.id },
		});
		if (!e.calendarEventId) {
			await ensureGroupCheckinSession(tx, checkinEventId, e.startsAt, null);
		}
	});
	return { checkinEventId };
}

/** Tie a check-in you already have to this group event (null = let go). */
export async function _connectCheckinToGroupEvent(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const v = z
		.object({ eventId: id, checkinEventId: id, connect: z.boolean() })
		.parse(input);
	requirePermission(user, "attendance.manage");
	const { e, resource } = await loadEvent(v.eventId);
	await needGroup(user, resource, false);
	const c = await db.checkinEvent.findFirst({
		where: { id: v.checkinEventId, archivedAt: null },
		select: {
			id: true,
			groupEventId: true,
			serviceTypeId: true,
			calendarEventId: true,
		},
	});
	if (!c) throw new NotFoundError("Check-in", v.checkinEventId);
	await db.$transaction(async (tx) => {
		if (!v.connect) {
			if (c.groupEventId !== e.id) return;
			await tx.checkinEvent.update({
				where: { id: c.id },
				data: { groupEventId: null },
			});
		} else {
			const free = !c.serviceTypeId && !c.calendarEventId;
			await tx.checkinEvent.update({
				where: { id: c.id },
				data: {
					groupEventId: e.id,
					// One with no dates of its own follows this event.
					...(free && e.calendarEventId
						? { calendarEventId: e.calendarEventId }
						: {}),
				},
			});
			if (free && !e.calendarEventId) {
				await ensureGroupCheckinSession(tx, c.id, e.startsAt, null);
			}
		}
		await audit(
			{
				actorUserId: user.id,
				action: v.connect
					? "attendance.group_event_linked"
					: "attendance.group_event_unlinked",
				entityType: "checkin_event",
				entityId: c.id,
				metadata: { groupEventId: e.id },
			},
			tx,
		);
	});
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(f: FormData, k: string): string {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
}

async function eventBack(eventId: string) {
	const e = await db.groupEvent.findUnique({
		where: { id: eventId },
		select: { groupId: true },
	});
	return e ? `/groups/${e.groupId}/events/${eventId}` : "/groups";
}

function refresh() {
	revalidatePath("/groups");
	revalidatePath("/calendar");
	revalidatePath("/registrations");
	revalidatePath("/checkins");
}

/** Do it, then back to the event (or `then`'s page); errors show there. */
async function run(
	eventId: string,
	work: () => Promise<string | undefined | unknown>,
	then?: (result: unknown) => string,
) {
	const back = await eventBack(eventId);
	let result: unknown;
	try {
		result = await work();
	} catch (err) {
		const msg = toActionError(err).error.message;
		redirect(
			`${back}?msg=${encodeURIComponent(msg.slice(0, 300))}#connections`,
		);
	}
	refresh();
	redirect(then ? then(result) : `${back}#connections`);
}

export async function putGroupEventOnCalendarFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	await run(eventId, () =>
		_putGroupEventOnCalendar(user, {
			eventId,
			calendarId: str(formData, "calendarId"),
		}),
	);
}

export async function takeGroupEventOffCalendarFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	await run(eventId, () => _takeGroupEventOffCalendar(user, { eventId }));
}

export async function newRegistrationForGroupEventFormAction(
	formData: FormData,
) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	// Straight into setting it up.
	await run(
		eventId,
		() => _newRegistrationForGroupEvent(user, { eventId }),
		(r) => `/registrations/${(r as { registrationId: string }).registrationId}`,
	);
}

export async function connectRegistrationToGroupEventFormAction(
	formData: FormData,
) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	await run(eventId, () =>
		_connectRegistrationToGroupEvent(user, {
			eventId,
			registrationId: str(formData, "registrationId"),
		}),
	);
}

export async function disconnectGroupEventRegistrationFormAction(
	formData: FormData,
) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	await run(eventId, () =>
		_disconnectGroupEventRegistration(user, { eventId }),
	);
}

export async function newCheckinForGroupEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	await run(eventId, () => _newCheckinForGroupEvent(user, { eventId }));
}

export async function connectCheckinToGroupEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	await run(eventId, () =>
		_connectCheckinToGroupEvent(user, {
			eventId,
			checkinEventId: str(formData, "checkinEventId"),
			connect: str(formData, "connect") !== "0",
		}),
	);
}
