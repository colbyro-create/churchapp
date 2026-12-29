// Group sessions on the church calendar (docs/07 § 141). Staff connect a
// session to a calendar (an existing one or a new "Group Sessions" one):
// the first and last day go on as all-day events ("Winter Groups begin" /
// "Winter Groups end"), and, if chosen, every group's session meetings go on
// too, tied to the group events the same way "Put on church calendar" ties
// them (docs/07 § 112). Meetings added later follow automatically.

import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { _createCalendar, _createEvent } from "@/modules/calendar/actions";
import { getChurchPlace } from "@/modules/calendar/queries";

type Tx = Prisma.TransactionClient;
const id = z.string().min(1).max(40);

export const NEW_CALENDAR = "new";
export const SESSIONS_CALENDAR_NAME = "Group Sessions";
const SESSIONS_CALENDAR_COLOR = "#6E9F6B"; // Sage (Church-wide is Sunshine)

export type CalendarChoice = { id: string; name: string; color: string };

/** Active calendars to pick from, plus the one a new connection defaults to. */
export async function listCalendarChoices(): Promise<{
	calendars: CalendarChoice[];
	suggested: string;
}> {
	const calendars = await db.calendar.findMany({
		where: { isActive: true },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true, color: true },
	});
	const own = calendars.find(
		(c) => c.name.toLowerCase() === SESSIONS_CALENDAR_NAME.toLowerCase(),
	);
	return { calendars, suggested: own?.id ?? NEW_CALENDAR };
}

const connectSchema = z.object({
	sessionId: id,
	calendarId: z.union([id, z.literal(NEW_CALENDAR)]),
	showMeetings: z.boolean().default(true),
});

async function loadSession(sessionId: string) {
	const s = await db.groupSession.findFirst({
		where: { id: sessionId, deletedAt: null },
		select: {
			id: true,
			name: true,
			startsOn: true,
			endsOn: true,
			calendarId: true,
			startEventId: true,
			endEventId: true,
			showMeetings: true,
		},
	});
	if (!s) throw new NotFoundError("GroupSession", sessionId);
	return s;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** The "begins" and "ends" all-day events. */
async function makeMarkers(
	user: AppUser,
	s: { name: string; startsOn: Date; endsOn: Date },
	calendarId: string,
): Promise<{ startEventId: string; endEventId: string }> {
	const description = `Small group session, ${ymd(s.startsOn)} to ${ymd(s.endsOn)}.`;
	const base = {
		calendarId,
		allDay: true,
		description,
		repeat: "none" as const,
	};
	const { id: startEventId } = await _createEvent(user, {
		...base,
		name: `${s.name} begin`,
		startDate: ymd(s.startsOn),
		endDate: ymd(s.startsOn),
	});
	const { id: endEventId } = await _createEvent(user, {
		...base,
		name: `${s.name} end`,
		startDate: ymd(s.endsOn),
		endDate: ymd(s.endsOn),
	});
	return { startEventId, endEventId };
}

async function dropMarkers(
	tx: Tx,
	s: { startEventId: string | null; endEventId: string | null },
) {
	const ids = [s.startEventId, s.endEventId].filter((x): x is string => !!x);
	if (ids.length === 0) return;
	await tx.event.updateMany({
		where: { id: { in: ids }, deletedAt: null },
		data: { deletedAt: new Date() },
	});
}

/**
 * Put this session's meetings that aren't on any calendar yet onto its
 * calendar. Runs after staff chose this; the person adding meetings
 * doesn't need calendar rights of their own. Returns how many went on.
 */
export async function placeSessionMeetings(
	sessionId: string,
	actorUserId: string,
): Promise<number> {
	const s = await db.groupSession.findFirst({
		where: { id: sessionId, deletedAt: null },
		select: {
			calendarId: true,
			showMeetings: true,
			calendar: { select: { isActive: true, isPublic: true } },
		},
	});
	if (!s?.calendarId || !s.showMeetings || !s.calendar?.isActive) return 0;
	const calendarId = s.calendarId;
	const meetings = await db.groupEvent.findMany({
		where: {
			sessionId,
			deletedAt: null,
			canceledAt: null,
			group: { deletedAt: null },
			OR: [
				{ calendarEventId: null },
				{ calendarEvent: { deletedAt: { not: null } } },
			],
		},
		select: {
			id: true,
			name: true,
			description: true,
			location: true,
			startsAt: true,
			endsAt: true,
		},
	});
	if (meetings.length === 0) return 0;
	const { campusId } = await getChurchPlace();
	const visibility = s.calendar.isPublic ? "public" : "private";
	await db.$transaction(async (tx) => {
		for (const m of meetings) {
			const e = await tx.event.create({
				data: {
					name: m.name,
					description: m.description,
					location: m.location,
					eventType: "gathering",
					campusId,
					calendarId,
					createdByUserId: actorUserId,
					approvalStatus: "approved",
					visibility,
					hideFromPublic: visibility !== "public",
					startsAt: m.startsAt,
					endsAt: m.endsAt,
					allDay: false,
				},
				select: { id: true },
			});
			await tx.groupEvent.update({
				where: { id: m.id },
				data: { calendarEventId: e.id },
			});
		}
	});
	return meetings.length;
}

/** Calendar events of this session's meetings come off; meetings stay. */
async function takeMeetingsOff(tx: Tx, sessionId: string, calendarId: string) {
	const tied = await tx.groupEvent.findMany({
		where: {
			sessionId,
			calendarEvent: { calendarId, deletedAt: null },
		},
		select: { id: true, calendarEventId: true },
	});
	const eventIds = tied
		.map((t) => t.calendarEventId)
		.filter((x): x is string => !!x);
	if (eventIds.length === 0) return 0;
	await tx.groupEvent.updateMany({
		where: { id: { in: tied.map((t) => t.id) } },
		data: { calendarEventId: null },
	});
	await tx.event.updateMany({
		where: { id: { in: eventIds } },
		data: { deletedAt: new Date() },
	});
	return eventIds.length;
}

export async function _connectSessionCalendar(
	user: AppUser,
	input: unknown,
): Promise<{ calendarName: string; meetings: number }> {
	const f = connectSchema.parse(input);
	requirePermission(user, "group.manage");
	requirePermission(user, "event.create");
	const s = await loadSession(f.sessionId);

	let calendarId = f.calendarId;
	if (calendarId === NEW_CALENDAR) {
		const existing = await db.calendar.findFirst({
			where: {
				name: { equals: SESSIONS_CALENDAR_NAME, mode: "insensitive" },
			},
			select: { id: true, isActive: true },
		});
		if (existing?.isActive) calendarId = existing.id;
		else if (existing) {
			throw new ValidationError(
				`The "${SESSIONS_CALENDAR_NAME}" calendar is turned off. Turn it back on in Calendar → Calendars, or pick another.`,
				[],
			);
		} else {
			requirePermission(user, "calendar.manage");
			({ id: calendarId } = await _createCalendar(user, {
				name: SESSIONS_CALENDAR_NAME,
				color: SESSIONS_CALENDAR_COLOR,
			}));
		}
	}
	const cal = await db.calendar.findFirst({
		where: { id: calendarId, isActive: true },
		select: { id: true, name: true },
	});
	if (!cal) throw new NotFoundError("Calendar", calendarId);

	// Moving to another calendar (or reconnecting): clear the old pieces.
	if (s.calendarId) {
		const oldCal = s.calendarId;
		await db.$transaction(async (tx) => {
			await dropMarkers(tx, s);
			await takeMeetingsOff(tx, s.id, oldCal);
		});
	}
	const markers = await makeMarkers(user, s, cal.id);
	await db.groupSession.update({
		where: { id: s.id },
		data: { calendarId: cal.id, ...markers, showMeetings: f.showMeetings },
	});
	const meetings = f.showMeetings
		? await placeSessionMeetings(s.id, user.id)
		: 0;
	await audit({
		actorUserId: user.id,
		action: "group.session_on_calendar",
		entityType: "GroupSession",
		entityId: s.id,
		metadata: { calendarId: cal.id, showMeetings: f.showMeetings, meetings },
	});
	return { calendarName: cal.name, meetings };
}

export async function _disconnectSessionCalendar(
	user: AppUser,
	input: unknown,
): Promise<{ removed: number }> {
	const { sessionId } = z.object({ sessionId: id }).parse(input);
	requirePermission(user, "group.manage");
	requirePermission(user, "event.delete");
	const s = await loadSession(sessionId);
	if (!s.calendarId) return { removed: 0 };
	const calendarId = s.calendarId;
	return db.$transaction(async (tx) => {
		await dropMarkers(tx, s);
		const removed = await takeMeetingsOff(tx, s.id, calendarId);
		await tx.groupSession.update({
			where: { id: s.id },
			data: { calendarId: null, startEventId: null, endEventId: null },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.session_off_calendar",
				entityType: "GroupSession",
				entityId: s.id,
				metadata: { calendarId, meetings: removed },
			},
			tx,
		);
		return { removed };
	});
}

/** Name or dates changed: redo the "begins" / "ends" events. */
export async function refreshSessionMarkers(
	user: AppUser,
	sessionId: string,
): Promise<void> {
	const s = await loadSession(sessionId);
	if (!s.calendarId || !can(user, "event.create")) return;
	const live = await db.calendar.findFirst({
		where: { id: s.calendarId, isActive: true },
		select: { id: true },
	});
	if (!live) return;
	await db.$transaction((tx) => dropMarkers(tx, s));
	const markers = await makeMarkers(user, s, s.calendarId);
	await db.groupSession.update({ where: { id: s.id }, data: markers });
}

/** Session deleted: its "begins" / "ends" events go too. */
export async function dropSessionMarkers(tx: Tx, sessionId: string) {
	const s = await tx.groupSession.findUnique({
		where: { id: sessionId },
		select: { startEventId: true, endEventId: true },
	});
	if (s) await dropMarkers(tx, s);
}
