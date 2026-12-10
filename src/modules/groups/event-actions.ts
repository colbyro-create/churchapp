// Group events, RSVPs and attendance (docs/07 § 39). Separate from the
// church calendar.
// - group.lead (a group's own leader, or group.edit): create / edit /
//   cancel / delete events, add meetings from the schedule, take attendance.
// - group.edit: event defaults (Settings).
// - group.join (yourself + your family) and active membership: RSVP.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { familyFor } from "@/modules/registrations/family";
import { meetingDates } from "./events-rules";
import { churchTodayKey, loadGroupResource } from "./queries";
import { visibleRoster } from "./rules";
import {
	addMeetingsSchema,
	attendanceSchema,
	cancelEventSchema,
	eventDefaultsSchema,
	eventIdSchema,
	groupEventSchema,
	rsvpSchema,
} from "./schema";

async function requireGroup(groupId: string) {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) throw new NotFoundError("Group", groupId);
	return loaded;
}

async function requireEvent(eventId: string) {
	const e = await db.groupEvent.findFirst({
		where: { id: eventId, deletedAt: null, group: { deletedAt: null } },
		select: {
			id: true,
			groupId: true,
			name: true,
			startsAt: true,
			canceledAt: true,
			askRsvp: true,
			allowGuests: true,
		},
	});
	if (!e) throw new NotFoundError("GroupEvent", eventId);
	const { resource, group } = await requireGroup(e.groupId);
	return { e, resource, group };
}

// ─── Event defaults ────────────────────────────────────────────────────────

export async function _saveEventDefaults(user: AppUser, input: unknown) {
	const f = eventDefaultsSchema.parse(input);
	requirePermission(user, "group.edit");
	await requireGroup(f.id);
	await db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id: f.id },
			data: {
				reminderDaysBefore: f.reminderDaysBefore ?? null,
				askRsvp: f.askRsvp,
				allowGuests: f.allowGuests,
				attendanceReminder: f.attendanceReminder,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.updated",
				entityType: "Group",
				entityId: f.id,
				metadata: { section: "event defaults" },
			},
			tx,
		);
	});
}

// ─── Events ────────────────────────────────────────────────────────────────

export async function _saveGroupEvent(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = groupEventSchema.parse(input);
	const { resource } = await requireGroup(f.groupId);
	requirePermission(user, "group.lead", resource);
	const { timezone } = await getChurchPlace();
	const data = {
		name: f.name,
		description: f.description ?? null,
		startsAt: fromCampusLocal(`${f.date}T${f.start}`, timezone),
		endsAt: fromCampusLocal(`${f.date}T${f.end}`, timezone),
		location: f.location ?? null,
		askRsvp: f.askRsvp,
		allowGuests: f.askRsvp && f.allowGuests,
		reminderDaysBefore: f.reminderDaysBefore ?? null,
	};
	return db.$transaction(async (tx) => {
		let id: string;
		if (f.id) {
			const existing = await tx.groupEvent.findFirst({
				where: { id: f.id, groupId: f.groupId, deletedAt: null },
				select: { id: true, startsAt: true },
			});
			if (!existing) throw new NotFoundError("GroupEvent", f.id);
			await tx.groupEvent.update({
				where: { id: f.id },
				data: {
					...data,
					// A new date gets a fresh reminder.
					...(existing.startsAt.getTime() !== data.startsAt.getTime()
						? { reminderSentAt: null }
						: {}),
				},
			});
			id = f.id;
		} else {
			({ id } = await tx.groupEvent.create({
				data: { ...data, groupId: f.groupId, createdByUserId: user.id },
				select: { id: true },
			}));
		}
		await audit(
			{
				actorUserId: user.id,
				action: f.id ? "group.event_updated" : "group.event_created",
				entityType: "Group",
				entityId: f.groupId,
				metadata: { eventId: id, name: f.name },
			},
			tx,
		);
		return { id };
	});
}

/**
 * Add the next N meetings from the group's schedule (e.g. every Sunday
 * 7–8 PM), skipping dates that already have an event at that time.
 */
export async function _addMeetingsFromSchedule(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ added: number }> {
	const { groupId, count } = addMeetingsSchema.parse(input);
	const { resource } = await requireGroup(groupId);
	requirePermission(user, "group.lead", resource);
	const g = await db.group.findUniqueOrThrow({
		where: { id: groupId },
		select: {
			name: true,
			meetsEvery: true,
			meetsDay: true,
			meetsStart: true,
			meetsEnd: true,
			location: true,
			askRsvp: true,
			allowGuests: true,
			reminderDaysBefore: true,
		},
	});
	if (!g.meetsEvery || g.meetsDay === null || !g.meetsStart) {
		throw new ValidationError(
			"Set the meeting schedule (how often, day and start time) in Settings first.",
			[],
		);
	}
	const { timezone } = await getChurchPlace();
	const todayKey = await churchTodayKey(now);
	const end = g.meetsEnd ?? g.meetsStart;
	const slots = meetingDates(
		{ every: g.meetsEvery, day: g.meetsDay },
		todayKey,
		count + 1,
	)
		.map((d) => ({
			startsAt: fromCampusLocal(`${d}T${g.meetsStart}`, timezone),
			endsAt: fromCampusLocal(`${d}T${end}`, timezone),
		}))
		.filter((s) => s.startsAt > now)
		.slice(0, count);
	const existing = new Set(
		(
			await db.groupEvent.findMany({
				where: {
					groupId,
					deletedAt: null,
					startsAt: { in: slots.map((s) => s.startsAt) },
				},
				select: { startsAt: true },
			})
		).map((e) => e.startsAt.getTime()),
	);
	const fresh = slots.filter((s) => !existing.has(s.startsAt.getTime()));
	if (fresh.length === 0) return { added: 0 };
	await db.$transaction(async (tx) => {
		await tx.groupEvent.createMany({
			data: fresh.map((s) => ({
				groupId,
				name: g.name,
				...s,
				location: g.location,
				askRsvp: g.askRsvp,
				allowGuests: g.askRsvp && g.allowGuests,
				reminderDaysBefore: g.reminderDaysBefore,
				createdByUserId: user.id,
			})),
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.events_added",
				entityType: "Group",
				entityId: groupId,
				metadata: { count: fresh.length },
			},
			tx,
		);
	});
	return { added: fresh.length };
}

export async function _setEventCanceled(user: AppUser, input: unknown) {
	const { eventId, canceled } = cancelEventSchema.parse(input);
	const { e, resource } = await requireEvent(eventId);
	requirePermission(user, "group.lead", resource);
	await db.$transaction(async (tx) => {
		await tx.groupEvent.update({
			where: { id: eventId },
			data: { canceledAt: canceled ? new Date() : null },
		});
		await audit(
			{
				actorUserId: user.id,
				action: canceled ? "group.event_canceled" : "group.event_restored",
				entityType: "Group",
				entityId: e.groupId,
				metadata: { eventId, name: e.name },
			},
			tx,
		);
	});
}

export async function _deleteGroupEvent(user: AppUser, input: unknown) {
	const { eventId } = eventIdSchema.parse(input);
	const { e, resource } = await requireEvent(eventId);
	requirePermission(user, "group.lead", resource);
	await db.$transaction(async (tx) => {
		await tx.groupEvent.update({
			where: { id: eventId },
			data: { deletedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.event_deleted",
				entityType: "Group",
				entityId: e.groupId,
				metadata: { eventId, name: e.name },
			},
			tx,
		);
	});
	return { groupId: e.groupId };
}

// ─── RSVPs ─────────────────────────────────────────────────────────────────

/** RSVP for yourself or someone in your family who's in the group. */
export async function _rsvpGroupEvent(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<void> {
	const f = rsvpSchema.parse(input);
	const family = await familyFor(user.personId, now);
	requirePermission(user, "group.join", {
		personIds: [f.personId],
		familyPersonIds: family.map((p) => p.id),
	});
	const { e, resource } = await requireEvent(f.eventId);
	if (!resource.memberPersonIds.includes(f.personId)) {
		throw new ConflictError("Only people in the group can answer.");
	}
	if (!e.askRsvp) throw new ConflictError("This event isn't asking for RSVPs.");
	if (e.canceledAt) throw new ConflictError("This event was canceled.");
	if (e.startsAt <= now) throw new ConflictError("This event has started.");
	const guests = e.allowGuests && f.response !== "no" ? f.guests : 0;
	await db.groupEventRsvp.upsert({
		where: { eventId_personId: { eventId: f.eventId, personId: f.personId } },
		create: {
			eventId: f.eventId,
			personId: f.personId,
			response: f.response,
			guests,
		},
		update: { response: f.response, guests },
	});
}

// ─── Attendance ────────────────────────────────────────────────────────────

/**
 * Take attendance: ticked people came, everyone else on the (visible)
 * roster didn't. Children a leader can't see are left untouched.
 */
export async function _saveAttendance(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<void> {
	const f = attendanceSchema.parse(input);
	const { e, resource } = await requireEvent(f.eventId);
	requirePermission(user, "group.lead", resource);
	if (e.startsAt > now) {
		throw new ConflictError("Take attendance once the meeting has started.");
	}
	const members = await db.groupMember.findMany({
		where: {
			groupId: e.groupId,
			status: "active",
			person: { deletedAt: null },
		},
		select: {
			personId: true,
			person: { select: { birthdate: true, householdId: true } },
		},
	});
	const family = await familyFor(user.personId, now);
	const { shown } = visibleRoster(
		members.map((m) => ({
			personId: m.personId,
			isChild: isProtectedMinor(m.person.birthdate, now),
			householdId: m.person.householdId,
		})),
		{
			seesMinors: can(user, "people.read_minors"),
			familyPersonIds: new Set(family.map((p) => p.id)),
		},
	);
	const present = new Set(f.presentPersonIds);
	await db.$transaction(async (tx) => {
		for (const m of shown) {
			await tx.groupEventAttendance.upsert({
				where: {
					eventId_personId: { eventId: f.eventId, personId: m.personId },
				},
				create: {
					eventId: f.eventId,
					personId: m.personId,
					attended: present.has(m.personId),
				},
				update: { attended: present.has(m.personId) },
			});
		}
		await tx.groupEvent.update({
			where: { id: f.eventId },
			data: { visitorCount: f.visitorCount, attendanceTakenAt: now },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.attendance_taken",
				entityType: "Group",
				entityId: e.groupId,
				metadata: {
					eventId: f.eventId,
					present: shown.filter((m) => present.has(m.personId)).length,
					visitors: f.visitorCount,
				},
			},
			tx,
		);
	});
}

// ─── Form wrappers ─────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function refresh() {
	revalidatePath("/groups", "layout");
	revalidatePath("/my", "layout");
}

/** "/groups/<id>" or "/my/groups/<id>" — where a group's pages live. */
function groupBase(formData: FormData, groupId: string): string {
	return str(formData, "app") === "my"
		? `/my/groups/${groupId}`
		: `/groups/${groupId}`;
}

export type EventFormState = {
	error?: string;
	field?: string;
	attempt: number;
	saved?: number;
};

function failure(err: unknown, prev: EventFormState): EventFormState {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	const issue = e.error.issues?.[0];
	return {
		error: issue?.message ?? e.error.message,
		field: issue?.path?.[0]?.toString(),
		attempt: (prev?.attempt ?? 0) + 1,
	};
}

async function bounce(
	to: string,
	fn: (user: AppUser) => Promise<unknown>,
): Promise<never> {
	const user = await getCurrentUser();
	let msg: string | null = null;
	try {
		await fn(user);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.message;
	}
	refresh();
	redirect(msg ? `${to}?msg=${encodeURIComponent(msg)}` : to);
}

export async function saveEventDefaultsFormAction(
	prev: EventFormState,
	formData: FormData,
): Promise<EventFormState> {
	const user = await getCurrentUser();
	try {
		await _saveEventDefaults(user, {
			id: str(formData, "id"),
			reminderDaysBefore:
				str(formData, "reminderOn") === "on"
					? str(formData, "reminderDaysBefore")
					: "",
			askRsvp: str(formData, "askRsvp"),
			allowGuests: str(formData, "allowGuests"),
			attendanceReminder: str(formData, "attendanceReminder"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	return { attempt: prev.attempt + 1, saved: Date.now() };
}

export async function saveGroupEventFormAction(
	prev: EventFormState,
	formData: FormData,
): Promise<EventFormState> {
	const user = await getCurrentUser();
	const groupId = str(formData, "groupId");
	let id: string;
	try {
		({ id } = await _saveGroupEvent(user, {
			groupId,
			id: str(formData, "id"),
			name: str(formData, "name"),
			description: str(formData, "description"),
			date: str(formData, "date"),
			start: str(formData, "start"),
			end: str(formData, "end"),
			location: str(formData, "location"),
			askRsvp: str(formData, "askRsvp"),
			allowGuests: str(formData, "allowGuests"),
			reminderDaysBefore:
				str(formData, "reminderOn") === "on"
					? str(formData, "reminderDaysBefore")
					: "",
		}));
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	redirect(`${groupBase(formData, groupId)}/events/${id}`);
}

export async function addMeetingsFormAction(formData: FormData): Promise<void> {
	const groupId = str(formData, "groupId");
	await bounce(`${groupBase(formData, groupId)}/events`, (user) =>
		_addMeetingsFromSchedule(user, {
			groupId,
			count: str(formData, "count") || "4",
		}),
	);
}

export async function setEventCanceledFormAction(
	formData: FormData,
): Promise<void> {
	const groupId = str(formData, "groupId");
	const eventId = str(formData, "eventId");
	await bounce(`${groupBase(formData, groupId)}/events/${eventId}`, (user) =>
		_setEventCanceled(user, {
			eventId,
			canceled: str(formData, "canceled") === "true",
		}),
	);
}

export async function deleteGroupEventFormAction(
	formData: FormData,
): Promise<void> {
	const groupId = str(formData, "groupId");
	await bounce(`${groupBase(formData, groupId)}/events`, (user) =>
		_deleteGroupEvent(user, { eventId: str(formData, "eventId") }),
	);
}

export async function rsvpFormAction(formData: FormData): Promise<void> {
	const groupId = str(formData, "groupId");
	const eventId = str(formData, "eventId");
	await bounce(`/my/groups/${groupId}/events/${eventId}`, (user) =>
		_rsvpGroupEvent(user, {
			eventId,
			personId: str(formData, "personId"),
			response: str(formData, "response"),
			guests: str(formData, "guests") || "0",
		}),
	);
}

export async function saveAttendanceFormAction(
	prev: EventFormState,
	formData: FormData,
): Promise<EventFormState> {
	const user = await getCurrentUser();
	try {
		await _saveAttendance(user, {
			eventId: str(formData, "eventId"),
			presentPersonIds: formData.getAll("present").map(String),
			visitorCount: str(formData, "visitorCount") || "0",
		});
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	return { attempt: prev.attempt + 1, saved: Date.now() };
}
