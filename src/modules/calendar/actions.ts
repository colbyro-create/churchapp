// Calendar writes (docs/07 § 27).
// - Events: event.create / event.update / event.delete (admin, staff,
//   planner create+edit; leaders by Calendar grant). Services are edited on
//   the service page, never here.
// - Calendars: calendar.manage (admin, staff, leaders with Calendar: manage).

"use server";

import type { Visibility } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz, fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { _connectEventRegistration } from "@/modules/connections/actions";
import { detachRegistrationsFrom } from "@/modules/connections/core";
import {
	carryFromCalendar,
	letGoOfCalendar,
} from "@/modules/groups/event-links";
import { _createRegistration } from "@/modules/registrations/actions";
import { type ApprovalStatus, approvalColumns, statusOnSave } from "./approval";
import { SERVICES_CALENDAR_ID } from "./constants";
import { addDays, dayOf, daysCovered, startOfDay, type Ymd } from "./grid";
import {
	isPlanError,
	type Plan,
	planOccurrences,
	shiftForm,
} from "./occurrences";
import { getChurchPlace } from "./queries";
import { formatRule, parseRule } from "./recurrence";
import {
	checkResourceIds,
	describeConflict,
	RoomConflictError,
	roomConflicts,
} from "./rooms/check";
import {
	calendarSchema,
	decideEventSchema,
	deleteEventSchema,
	type EventForm,
	eventFormSchema,
	moveEventSchema,
	setCalendarActiveSchema,
	setCalendarApprovalSchema,
	setCalendarPublicSchema,
	updateCalendarSchema,
	updateEventSchema,
} from "./schema";

// ─── Events ────────────────────────────────────────────────────────────────
// Repeating events (docs/07 § 29): each occurrence is its own row. The
// first holds `recurrenceRule`; the rest point to it with
// `recurrenceParentId`. Changing "this and following" or "all" replaces
// those rows with a fresh series built from the form.

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

function planOrThrow(f: EventForm, tz: string): Plan {
	const p = planOccurrences(f, tz);
	if (isPlanError(p)) {
		throw new ValidationError(p.message, [
			{ path: [p.field], message: p.message },
		]);
	}
	return p;
}

async function assertCalendarOpen(calendarId: string) {
	const cal = await db.calendar.findUnique({
		where: { id: calendarId },
		select: { isActive: true, requiresApproval: true, isPublic: true },
	});
	if (!cal?.isActive) {
		throw new ValidationError("Pick a calendar.", [
			{ path: ["calendarId"], message: "Pick a calendar." },
		]);
	}
	return cal;
}

/** Rooms: valid ids, and stop (unless allowed) when one is already booked. */
async function checkRooms(
	f: EventForm,
	plan: Plan,
	excludeEventIds: string[] = [],
): Promise<{ resourceIds: string[]; overridden: number }> {
	const resourceIds = await checkResourceIds(f.resourceIds);
	const conflicts = await roomConflicts(
		plan.timings,
		resourceIds,
		excludeEventIds,
	);
	if (conflicts.length && !f.allowConflicts) {
		throw new RoomConflictError(conflicts);
	}
	return { resourceIds, overridden: conflicts.length };
}

/**
 * Private / Link only / Public for a save (docs/07 § 108). Old callers send
 * only hideFromPublic. Making an event Public on a calendar that isn't
 * public needs calendar.publish (admin + staff), as making a calendar
 * public does.
 */
function visibilityFor(
	user: AppUser,
	f: EventForm,
	cal: { isPublic: boolean },
	/** The event's setting before this save (already Public stays allowed). */
	previous?: Visibility,
): { visibility: Visibility; hideFromPublic: boolean } {
	// Not chosen: the old "hide" box, else keep what it was, else follow the
	// calendar (public calendar → Public, otherwise Private).
	const visibility: Visibility =
		f.visibility ??
		(f.hideFromPublic
			? "private"
			: (previous ?? (cal.isPublic ? "public" : "private")));
	if (
		visibility === "public" &&
		previous !== "public" &&
		!cal.isPublic &&
		!can(user, "calendar.publish")
	) {
		throw new ValidationError(
			"Only admins and staff can make an event on this calendar Public. Pick Link only, or ask them.",
			[{ path: ["visibility"], message: "Pick Link only or Private." }],
		);
	}
	return { visibility, hideFromPublic: visibility !== "public" };
}

/** Save the planned occurrences; returns the first one's id. */
async function writeSeries(
	tx: Tx,
	user: AppUser,
	f: EventForm,
	campusId: string,
	plan: Plan,
	extra: {
		resourceIds: string[];
		status: ApprovalStatus;
		/** Keep the event graphic when a series is rebuilt (docs/07 § 36). */
		imageKey?: string | null;
		visibility: { visibility: Visibility; hideFromPublic: boolean };
	},
): Promise<string> {
	const common = {
		name: f.name,
		description: f.description ?? null,
		location: f.location ?? null,
		eventType: "gathering" as const,
		campusId,
		calendarId: f.calendarId,
		createdByUserId: user.id,
		approvalStatus: extra.status,
		...extra.visibility,
		featured: f.featured,
		imageKey: extra.imageKey ?? null,
	};
	const [first, ...rest] = plan.timings;
	const root = await tx.event.create({
		data: {
			...common,
			...first,
			recurrenceRule: plan.rule,
			originalStartsAt: plan.rule ? first.startsAt : null,
		},
		select: { id: true },
	});
	const ids = [root.id];
	if (rest.length) {
		const more = await tx.event.createManyAndReturn({
			data: rest.map((t) => ({
				...common,
				...t,
				recurrenceParentId: root.id,
				originalStartsAt: t.startsAt,
			})),
			select: { id: true },
		});
		ids.push(...more.map((m) => m.id));
	}
	if (extra.resourceIds.length) {
		await tx.eventResource.createMany({
			data: ids.flatMap((eventId) =>
				extra.resourceIds.map((resourceId) => ({ eventId, resourceId })),
			),
		});
	}
	return root.id;
}

export async function _createEvent(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = eventFormSchema.parse(input);
	requirePermission(user, "event.create");
	const cal = await assertCalendarOpen(f.calendarId);
	const vis = visibilityFor(user, f, cal);
	const place = await getChurchPlace();
	const plan = planOrThrow(f, place.timezone);
	const rooms = await checkRooms(f, plan);
	const status = statusOnSave({
		requiresApproval: cal.requiresApproval,
		canApprove: can(user, "event.approve"),
	});
	return db.$transaction(async (tx) => {
		const id = await writeSeries(tx, user, f, place.campusId, plan, {
			resourceIds: rooms.resourceIds,
			status,
			visibility: vis,
		});
		await audit(
			{
				actorUserId: user.id,
				action: "event.created",
				entityType: "Event",
				entityId: id,
				metadata: {
					calendarId: f.calendarId,
					occurrences: plan.timings.length,
					rule: plan.rule,
					resourceIds: rooms.resourceIds,
					roomConflictsOverridden: rooms.overridden,
					approvalStatus: status,
				},
			},
			tx,
		);
		return { id };
	});
}

async function loadEditable(id: string) {
	const e = await db.event.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			name: true,
			startsAt: true,
			endsAt: true,
			allDay: true,
			recurrenceRule: true,
			recurrenceParentId: true,
			approvalStatus: true,
			imageKey: true,
			visibility: true,
			servicePlan: { select: { id: true } },
			calendar: { select: { requiresApproval: true } },
			resources: { select: { resourceId: true } },
		},
	});
	if (!e) throw new NotFoundError("Event", id);
	if (e.servicePlan) {
		throw new ValidationError("Services are changed on the service page.", []);
	}
	const seriesId = e.recurrenceParentId ?? (e.recurrenceRule ? e.id : null);
	return { ...e, seriesId };
}

/** Live rows of a series, optionally only from `from` on. */
function seriesWhere(seriesId: string, from?: Date) {
	return {
		deletedAt: null,
		OR: [{ id: seriesId }, { recurrenceParentId: seriesId }],
		...(from ? { startsAt: { gte: from } } : {}),
	};
}

/** End the series the day before `day` (for "this and following"). */
async function endSeriesBefore(tx: Tx, seriesId: string, day: Ymd) {
	const root = await tx.event.findUnique({
		where: { id: seriesId },
		select: { recurrenceRule: true },
	});
	const rule = root?.recurrenceRule ? parseRule(root.recurrenceRule) : null;
	if (!rule) return;
	await tx.event.update({
		where: { id: seriesId },
		data: {
			recurrenceRule: formatRule({
				...rule,
				count: undefined,
				until: addDays(day, -1),
			}),
		},
	});
}

export async function _updateEvent(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const { id, scope, ...f } = updateEventSchema.parse(input);
	requirePermission(user, "event.update");
	const e = await loadEditable(id);
	const cal = await assertCalendarOpen(f.calendarId);
	const vis = visibilityFor(user, f, cal, e.visibility);
	const place = await getChurchPlace();
	const tz = place.timezone;
	const status = statusOnSave({
		requiresApproval: cal.requiresApproval,
		canApprove: can(user, "event.approve"),
		previous: e.approvalStatus,
	});

	// Just this one (or a plain event staying plain): edit the row in place.
	if ((e.seriesId && scope === "one") || (!e.seriesId && f.repeat === "none")) {
		const onePlan = planOrThrow({ ...f, repeat: "none" }, tz);
		const one = onePlan.timings[0];
		const rooms = await checkRooms(f, onePlan, [id]);
		await db.$transaction(async (tx) => {
			await tx.event.update({
				where: { id },
				data: {
					name: f.name,
					description: f.description ?? null,
					location: f.location ?? null,
					calendarId: f.calendarId,
					...vis,
					featured: f.featured,
					...one,
					...approvalColumns(status),
				},
			});
			// A group event on this date follows it (docs/07 § 112).
			await carryFromCalendar(tx, id);
			await tx.eventResource.deleteMany({ where: { eventId: id } });
			if (rooms.resourceIds.length) {
				await tx.eventResource.createMany({
					data: rooms.resourceIds.map((resourceId) => ({
						eventId: id,
						resourceId,
					})),
				});
			}
			await audit(
				{
					actorUserId: user.id,
					action: "event.updated",
					entityType: "Event",
					entityId: id,
					metadata: {
						scope: "one",
						resourceIds: rooms.resourceIds,
						roomConflictsOverridden: rooms.overridden,
						approvalStatus: status,
					},
				},
				tx,
			);
		});
		return { id };
	}

	// Otherwise replace rows with a new series built from the form.
	let form = f;
	let replace: Record<string, unknown> = { id }; // a plain event becoming a series
	if (e.seriesId && scope === "all") {
		// Keep the series' first day, moved by however far this one moved.
		const root = await db.event.findUniqueOrThrow({
			where: { id: e.seriesId },
			select: { startsAt: true },
		});
		const movedDays = Math.round(
			(Date.parse(`${f.startDate}T00:00Z`) -
				Date.parse(`${dayOf(e.startsAt, tz)}T00:00Z`)) /
				86_400_000,
		);
		form = shiftForm(f, addDays(dayOf(root.startsAt, tz), movedDays));
		replace = seriesWhere(e.seriesId);
	} else if (e.seriesId) {
		replace = seriesWhere(e.seriesId, e.startsAt);
	}
	const plan = planOrThrow(form, tz);
	const replacedIds = (
		await db.event.findMany({ where: replace, select: { id: true } })
	).map((r) => r.id);
	const rooms = await checkRooms(form, plan, replacedIds);
	return db.$transaction(async (tx) => {
		if (e.seriesId && scope === "following" && e.seriesId !== id) {
			await endSeriesBefore(tx, e.seriesId, dayOf(e.startsAt, tz));
		}
		await letGoOfCalendar(tx, replace);
		const gone = await tx.event.updateMany({
			where: replace,
			data: { deletedAt: new Date() },
		});
		const newId = await writeSeries(tx, user, form, place.campusId, plan, {
			resourceIds: rooms.resourceIds,
			status,
			imageKey: e.imageKey,
			visibility: vis,
		});
		await audit(
			{
				actorUserId: user.id,
				action: "event.updated",
				entityType: "Event",
				entityId: newId,
				metadata: {
					scope,
					replaced: gone.count,
					occurrences: plan.timings.length,
					rule: plan.rule,
					from: id,
					resourceIds: rooms.resourceIds,
					roomConflictsOverridden: rooms.overridden,
					approvalStatus: status,
				},
			},
			tx,
		);
		return { id: newId };
	});
}

export async function _deleteEvent(
	user: AppUser,
	input: unknown,
): Promise<{ count: number }> {
	const { id, scope } = deleteEventSchema.parse(input);
	requirePermission(user, "event.delete");
	const e = await loadEditable(id);
	const place = await getChurchPlace();
	const where =
		!e.seriesId || scope === "one"
			? { id }
			: scope === "all"
				? seriesWhere(e.seriesId)
				: seriesWhere(e.seriesId, e.startsAt);
	return db.$transaction(async (tx) => {
		if (e.seriesId && scope === "following" && e.seriesId !== id) {
			await endSeriesBefore(tx, e.seriesId, dayOf(e.startsAt, place.timezone));
		}
		// Registrations on these dates carry on, on their own (docs/07 § 79).
		const detached = await detachRegistrationsFrom(tx, where);
		// Group events stay in Groups, just off the calendar (docs/07 § 112).
		await letGoOfCalendar(tx, where);
		const { count } = await tx.event.updateMany({
			where,
			data: { deletedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "event.deleted",
				entityType: "Event",
				entityId: id,
				metadata: {
					name: e.name,
					scope: e.seriesId ? scope : "one",
					count,
					registrationsKept: detached,
				},
			},
			tx,
		);
		return { count };
	});
}

/** Drag to move one occurrence; keeps its length. */
export async function _moveEvent(user: AppUser, input: unknown): Promise<void> {
	const { id, date, time, force } = moveEventSchema.parse(input);
	requirePermission(user, "event.update");
	const e = await loadEditable(id);
	const { timezone } = await getChurchPlace();
	let startsAt: Date;
	if (e.allDay) startsAt = startOfDay(date, timezone);
	else {
		const keep = formatInCampusTz(
			e.startsAt,
			timezone,
			"inputDatetimeLocal",
		).slice(11);
		startsAt = fromCampusLocal(`${date}T${time ?? keep}`, timezone);
	}
	const length = e.endsAt ? e.endsAt.getTime() - e.startsAt.getTime() : null;
	// All-day: keep the number of days, landing on local midnights.
	const endsAt =
		length === null
			? null
			: e.allDay
				? startOfDay(addDays(date, daysCovered(e, timezone).length), timezone)
				: new Date(startsAt.getTime() + length);
	if (startsAt.getTime() === e.startsAt.getTime()) return;
	const conflicts = await roomConflicts(
		[{ startsAt, endsAt }],
		e.resources.map((r) => r.resourceId),
		[id],
	);
	if (conflicts.length && !force) throw new RoomConflictError(conflicts);
	const status = statusOnSave({
		requiresApproval: e.calendar?.requiresApproval ?? false,
		canApprove: can(user, "event.approve"),
		previous: e.approvalStatus,
	});
	await db.$transaction(async (tx) => {
		await tx.event.update({
			where: { id },
			data: { startsAt, endsAt, ...approvalColumns(status) },
		});
		await carryFromCalendar(tx, id);
		await audit(
			{
				actorUserId: user.id,
				action: "event.moved",
				entityType: "Event",
				entityId: id,
				metadata: {
					from: e.startsAt.toISOString(),
					to: startsAt.toISOString(),
					roomConflictsOverridden: conflicts.length,
					approvalStatus: status,
				},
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

/** Admins choose which calendars need approval (docs/07 § 30). */
export async function _setCalendarApproval(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, requiresApproval } = setCalendarApprovalSchema.parse(input);
	requirePermission(user, "calendar.require_approval");
	const cal = await db.calendar.findUnique({ where: { id } });
	if (!cal) throw new NotFoundError("Calendar", id);
	await db.$transaction(async (tx) => {
		await tx.calendar.update({ where: { id }, data: { requiresApproval } });
		// Turning approval off: nothing should stay stuck waiting.
		const released = requiresApproval
			? { count: 0 }
			: await tx.event.updateMany({
					where: { calendarId: id, approvalStatus: "pending", deletedAt: null },
					data: { approvalStatus: "approved" },
				});
		await audit(
			{
				actorUserId: user.id,
				action: requiresApproval
					? "calendar.approval_on"
					: "calendar.approval_off",
				entityType: "Calendar",
				entityId: id,
				metadata: { name: cal.name, released: released.count },
			},
			tx,
		);
	});
}

/** Make a calendar public or private. That sets what its new events start
 * as; with `alsoUpcoming` its upcoming events change too (docs/07 § 108). */
export async function _setCalendarPublic(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, isPublic, alsoUpcoming } = setCalendarPublicSchema.parse(input);
	requirePermission(user, "calendar.publish");
	const cal = await db.calendar.findUnique({ where: { id } });
	if (!cal) throw new NotFoundError("Calendar", id);
	await db.$transaction(async (tx) => {
		await tx.calendar.update({ where: { id }, data: { isPublic } });
		let changed = 0;
		if (alsoUpcoming) {
			const now = new Date();
			const res = await tx.event.updateMany({
				where: {
					deletedAt: null,
					visibility: isPublic ? "private" : "public",
					OR: [
						{ calendarId: id },
						...(id === SERVICES_CALENDAR_ID ? [{ calendarId: null }] : []),
					],
					AND: [
						{
							OR: [
								{ endsAt: { gte: now } },
								{ endsAt: null, startsAt: { gte: now } },
							],
						},
					],
				},
				data: isPublic
					? { visibility: "public", hideFromPublic: false }
					: { visibility: "private", hideFromPublic: true },
			});
			changed = res.count;
		}
		await audit(
			{
				actorUserId: user.id,
				action: isPublic ? "calendar.made_public" : "calendar.made_private",
				entityType: "Calendar",
				entityId: id,
				metadata: { name: cal.name, upcomingChanged: changed },
			},
			tx,
		);
	});
}

// ─── Approvals ─────────────────────────────────────────────────────────────

/** Approve or turn down a pending event — every pending date of its series. */
export async function _decideEvent(
	user: AppUser,
	input: unknown,
): Promise<{ count: number }> {
	const { id, decision, note } = decideEventSchema.parse(input);
	requirePermission(user, "event.approve");
	const e = await loadEditable(id);
	const status = decision === "approve" ? "approved" : "rejected";
	const where = {
		...(e.seriesId ? seriesWhere(e.seriesId) : { id, deletedAt: null }),
		approvalStatus: "pending" as const,
	};
	return db.$transaction(async (tx) => {
		const { count } = await tx.event.updateMany({
			where,
			data: {
				approvalStatus: status,
				approvedByUserId: user.id,
				approvedAt: new Date(),
				approvalNote: decision === "reject" ? (note ?? null) : null,
			},
		});
		if (!count) throw new ConflictError("Someone already decided this one.");
		await audit(
			{
				actorUserId: user.id,
				action: decision === "approve" ? "event.approved" : "event.rejected",
				entityType: "Event",
				entityId: id,
				metadata: { name: e.name, count, note: note ?? null },
			},
			tx,
		);
		return { count };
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
	"repeat",
	"ends",
	"until",
	"count",
	"scope",
	"allowConflicts",
] as const;

export type EventFormState = {
	error?: string;
	field?: string;
	values?: Record<string, string>;
	/** Room clashes, one line each; the form offers "Book anyway". */
	conflicts?: string[];
	attempt: number;
};

function readEventForm(formData: FormData) {
	const values: Record<string, string> = {};
	for (const k of EVENT_FIELDS) values[k] = str(formData, k);
	values.allDay = formData.get("allDay") ? "on" : "";
	// Registration for a new event (docs/07 § 79): "", "new" or an id.
	values.registration =
		str(formData, "registration") || (formData.get("takeSignups") ? "new" : "");
	values.hideFromPublic = formData.get("hideFromPublic") ? "on" : "";
	values.visibility = str(formData, "visibility");
	values.featured = formData.get("featured") ? "on" : "";
	const days = formData
		.getAll("days")
		.filter((v): v is string => typeof v === "string");
	values.days = days.join(",");
	const resourceIds = formData
		.getAll("resourceIds")
		.filter((v): v is string => typeof v === "string");
	values.resourceIds = resourceIds.join(",");
	return {
		values,
		input: {
			...values,
			allDay: values.allDay === "on",
			days,
			repeat: values.repeat || "none",
			ends: values.ends || "until",
			scope: values.scope || "one",
			resourceIds,
			allowConflicts: values.allowConflicts === "on",
			hideFromPublic: values.hideFromPublic === "on",
			visibility: values.visibility || undefined,
			featured: values.featured === "on",
		},
	};
}

async function formFailure(
	err: unknown,
	prev: EventFormState,
	values: Record<string, string>,
): Promise<EventFormState> {
	const attempt = (prev?.attempt ?? 0) + 1;
	if (err instanceof RoomConflictError) {
		const { timezone } = await getChurchPlace();
		return {
			error: err.message,
			field: "conflicts",
			conflicts: err.conflicts
				.slice(0, 8)
				.map((c) => describeConflict(c, timezone))
				.concat(
					err.conflicts.length > 8
						? [`…and ${err.conflicts.length - 8} more`]
						: [],
				),
			values,
			attempt,
		};
	}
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
	// New event with a registration: make one, or connect one already made.
	if (!id && values.registration && can(user, "registration.manage")) {
		if (values.registration === "new") {
			const reg = await _createRegistration(user, { eventId: savedId });
			redirect(`/registrations/${reg.id}/configuration?new=1`);
		}
		await _connectEventRegistration(user, {
			eventId: savedId,
			registrationId: values.registration,
		});
		redirect(`/registrations/${values.registration}/configuration/calendar`);
	}
	redirect(`/calendar/events/${savedId}`);
}

export async function deleteEventFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _deleteEvent(user, {
		id: str(formData, "id"),
		scope: str(formData, "scope") || "one",
	});
	revalidatePath("/calendar");
	redirect(
		`/calendar?month=${str(formData, "month")}`.replace(/\?month=$/, ""),
	);
}

/** Called by the week/day grid after a drag. */
export async function moveEventAction(input: {
	id: string;
	date: string;
	time?: string;
	force?: boolean;
}): Promise<{ ok: boolean; message?: string; conflict?: boolean }> {
	const user = await getCurrentUser();
	try {
		await _moveEvent(user, input);
	} catch (err) {
		if (err instanceof RoomConflictError) {
			const { timezone } = await getChurchPlace();
			return {
				ok: false,
				conflict: true,
				message: `${err.message}\n${err.conflicts
					.slice(0, 5)
					.map((c) => describeConflict(c, timezone))
					.join("\n")}`,
			};
		}
		const e = toActionError(err);
		return { ok: false, message: e.error.message };
	}
	revalidatePath("/calendar");
	return { ok: true };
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

export async function setCalendarApprovalFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setCalendarApproval(user, {
		id: str(formData, "id"),
		requiresApproval: str(formData, "requiresApproval") === "true",
	});
	revalidatePath("/calendar");
	redirect("/calendar/calendars");
}

export async function setCalendarPublicFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setCalendarPublic(user, {
		id: str(formData, "id"),
		isPublic: str(formData, "isPublic") === "true",
		alsoUpcoming: formData.get("alsoUpcoming") === "on",
	});
	revalidatePath("/calendar");
	redirect("/calendar/calendars");
}

export async function decideEventFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	await _decideEvent(user, {
		id,
		decision: str(formData, "decision"),
		note: str(formData, "note"),
	});
	revalidatePath("/calendar");
	const back = str(formData, "back");
	redirect(back === "event" ? `/calendar/events/${id}` : "/calendar/approvals");
}
