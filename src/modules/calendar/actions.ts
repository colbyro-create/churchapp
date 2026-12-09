// Calendar writes (docs/07 § 27).
// - Events: event.create / event.update / event.delete (admin, staff,
//   planner create+edit; leaders by Calendar grant). Services are edited on
//   the service page, never here.
// - Calendars: calendar.manage (admin, staff, leaders with Calendar: manage).

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "./queries";
import {
	calendarSchema,
	deleteEventSchema,
	eventFormSchema,
	setCalendarActiveSchema,
	updateCalendarSchema,
	updateEventSchema,
} from "./schema";
import { formToTiming, isTimingError, type Timing } from "./timing";

// ─── Events ────────────────────────────────────────────────────────────────

async function resolveTiming(
	form: Parameters<typeof formToTiming>[0],
	tz: string,
): Promise<Timing> {
	const t = formToTiming(form, tz);
	if (isTimingError(t)) {
		throw new ValidationError(t.message, [
			{ path: [t.field], message: t.message },
		]);
	}
	return t;
}

async function assertCalendarOpen(calendarId: string) {
	const cal = await db.calendar.findUnique({
		where: { id: calendarId },
		select: { isActive: true },
	});
	if (!cal?.isActive) {
		throw new ValidationError("Pick a calendar.", [
			{ path: ["calendarId"], message: "Pick a calendar." },
		]);
	}
}

export async function _createEvent(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = eventFormSchema.parse(input);
	requirePermission(user, "event.create");
	await assertCalendarOpen(f.calendarId);
	const place = await getChurchPlace();
	const t = await resolveTiming(f, place.timezone);
	return db.$transaction(async (tx) => {
		const e = await tx.event.create({
			data: {
				name: f.name,
				description: f.description ?? null,
				location: f.location ?? null,
				eventType: "gathering",
				campusId: place.campusId,
				calendarId: f.calendarId,
				allDay: t.allDay,
				startsAt: t.startsAt,
				endsAt: t.endsAt,
				createdByUserId: user.id,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "event.created",
				entityType: "Event",
				entityId: e.id,
				metadata: { calendarId: f.calendarId },
			},
			tx,
		);
		return e;
	});
}

async function loadEditable(id: string) {
	const e = await db.event.findFirst({
		where: { id, deletedAt: null },
		select: { id: true, name: true, servicePlan: { select: { id: true } } },
	});
	if (!e) throw new NotFoundError("Event", id);
	if (e.servicePlan) {
		throw new ValidationError("Services are changed on the service page.", []);
	}
	return e;
}

export async function _updateEvent(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const { id, ...f } = updateEventSchema.parse(input);
	requirePermission(user, "event.update");
	await loadEditable(id);
	await assertCalendarOpen(f.calendarId);
	const place = await getChurchPlace();
	const t = await resolveTiming(f, place.timezone);
	await db.$transaction(async (tx) => {
		await tx.event.update({
			where: { id },
			data: {
				name: f.name,
				description: f.description ?? null,
				location: f.location ?? null,
				calendarId: f.calendarId,
				allDay: t.allDay,
				startsAt: t.startsAt,
				endsAt: t.endsAt,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "event.updated",
				entityType: "Event",
				entityId: id,
			},
			tx,
		);
	});
	return { id };
}

export async function _deleteEvent(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id } = deleteEventSchema.parse(input);
	requirePermission(user, "event.delete");
	const e = await loadEditable(id);
	await db.$transaction(async (tx) => {
		await tx.event.update({ where: { id }, data: { deletedAt: new Date() } });
		await audit(
			{
				actorUserId: user.id,
				action: "event.deleted",
				entityType: "Event",
				entityId: id,
				metadata: { name: e.name },
			},
			tx,
		);
	});
}

// ─── Calendars ─────────────────────────────────────────────────────────────

async function assertCalendarNameFree(name: string, exceptId?: string) {
	const clash = await db.calendar.findFirst({
		where: {
			name: { equals: name, mode: "insensitive" },
			...(exceptId ? { NOT: { id: exceptId } } : {}),
		},
		select: { id: true },
	});
	if (clash)
		throw new ConflictError(`There's already a calendar called "${name}".`);
}

export async function _createCalendar(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const { name, color } = calendarSchema.parse(input);
	requirePermission(user, "calendar.manage");
	await assertCalendarNameFree(name);
	return db.$transaction(async (tx) => {
		const last = await tx.calendar.aggregate({ _max: { sortOrder: true } });
		const c = await tx.calendar.create({
			data: { name, color, sortOrder: (last._max.sortOrder ?? 0) + 1 },
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "calendar.created",
				entityType: "Calendar",
				entityId: c.id,
				metadata: { name, color },
			},
			tx,
		);
		return c;
	});
}

export async function _updateCalendar(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, name, color } = updateCalendarSchema.parse(input);
	requirePermission(user, "calendar.manage");
	const cal = await db.calendar.findUnique({ where: { id } });
	if (!cal) throw new NotFoundError("Calendar", id);
	await assertCalendarNameFree(name, id);
	await db.$transaction(async (tx) => {
		await tx.calendar.update({ where: { id }, data: { name, color } });
		await audit(
			{
				actorUserId: user.id,
				action: "calendar.updated",
				entityType: "Calendar",
				entityId: id,
				metadata: {
					from: { name: cal.name, color: cal.color },
					to: { name, color },
				},
			},
			tx,
		);
	});
}

export async function _setCalendarActive(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, isActive } = setCalendarActiveSchema.parse(input);
	requirePermission(user, "calendar.manage");
	const cal = await db.calendar.findUnique({
		where: { id },
		select: { id: true },
	});
	if (!cal) throw new NotFoundError("Calendar", id);
	await db.$transaction(async (tx) => {
		await tx.calendar.update({ where: { id }, data: { isActive } });
		await audit(
			{
				actorUserId: user.id,
				action: isActive ? "calendar.restored" : "calendar.archived",
				entityType: "Calendar",
				entityId: id,
			},
			tx,
		);
	});
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

const EVENT_FIELDS = [
	"name",
	"calendarId",
	"startDate",
	"startTime",
	"endDate",
	"endTime",
	"location",
	"description",
] as const;

export type EventFormState = {
	error?: string;
	field?: string;
	values?: Record<string, string>;
	attempt: number;
};

function readEventForm(formData: FormData) {
	const values: Record<string, string> = {};
	for (const k of EVENT_FIELDS) values[k] = str(formData, k);
	values.allDay = formData.get("allDay") ? "on" : "";
	return { values, input: { ...values, allDay: values.allDay === "on" } };
}

function formFailure(
	err: unknown,
	prev: EventFormState,
	values: Record<string, string>,
): EventFormState {
	const attempt = (prev?.attempt ?? 0) + 1;
	if (err instanceof ValidationError) {
		return {
			error: err.message,
			field: err.issues?.[0]?.path[0]?.toString(),
			values,
			attempt,
		};
	}
	if (err instanceof ZodError) {
		const i = err.issues[0];
		return {
			error: i?.message ?? "Check the form.",
			field: i?.path[0]?.toString(),
			values,
			attempt,
		};
	}
	throw err;
}

export async function saveEventFormAction(
	prev: EventFormState,
	formData: FormData,
): Promise<EventFormState> {
	const user = await getCurrentUser();
	const { values, input } = readEventForm(formData);
	const id = str(formData, "id");
	let savedId: string;
	try {
		savedId = id
			? (await _updateEvent(user, { ...input, id })).id
			: (await _createEvent(user, input)).id;
	} catch (err) {
		return formFailure(err, prev, values);
	}
	revalidatePath("/calendar");
	redirect(`/calendar/events/${savedId}`);
}

export async function deleteEventFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _deleteEvent(user, { id: str(formData, "id") });
	revalidatePath("/calendar");
	redirect(
		`/calendar?month=${str(formData, "month")}`.replace(/\?month=$/, ""),
	);
}

export async function createCalendarFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _createCalendar(user, {
		name: str(formData, "name"),
		color: str(formData, "color"),
	});
	revalidatePath("/calendar");
	redirect("/calendar/calendars");
}

export async function updateCalendarFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _updateCalendar(user, {
		id: str(formData, "id"),
		name: str(formData, "name"),
		color: str(formData, "color"),
	});
	revalidatePath("/calendar");
	redirect("/calendar/calendars");
}

export async function setCalendarActiveFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setCalendarActive(user, {
		id: str(formData, "id"),
		isActive: str(formData, "isActive") === "true",
	});
	revalidatePath("/calendar");
	redirect("/calendar/calendars");
}
