// A group event's connections (docs/07 § 112): the church calendar, a
// registration and check-ins. Shared pieces run inside other modules'
// transactions so everything stays in step. Not "use server".
//
// - On the calendar: name, description, place, date and time are kept the
//   same both ways (edit either one).
// - Registration: a registration of its own with the group event's details
//   copied in and kept in step; also tied to the calendar event when there
//   is one.
// - Check-in: follows the calendar event when there is one; otherwise it
//   has one date (a stored session) that moves with the group event.

import "server-only";
import type { Prisma } from "@prisma/client";
import { ConflictError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { approvalColumns, statusOnSave } from "@/modules/calendar/approval";
import {
	describeConflict,
	roomConflicts,
} from "@/modules/calendar/rooms/check";

type Tx = Prisma.TransactionClient;

/** "HH:MM" in church time, for a check-in's usual start time. */
export function churchTime(d: Date, timezone: string): string {
	return formatInCampusTz(d, timezone, "inputDatetimeLocal").slice(11, 16);
}

type GroupEventFields = {
	id: string;
	name: string;
	description: string | null;
	location: string | null;
	startsAt: Date;
	endsAt: Date;
	calendarEventId: string | null;
};

/**
 * After a group event is saved: carry its name, place, date and time to
 * its calendar event, registration and check-ins. A time that clashes with
 * a room booked on the calendar event stops the save.
 */
export async function carryFromGroupEvent(
	tx: Tx,
	user: AppUser,
	e: GroupEventFields,
	before: { startsAt: Date },
	timezone: string,
): Promise<void> {
	if (e.calendarEventId) {
		const cal = await tx.event.findFirst({
			where: { id: e.calendarEventId, deletedAt: null },
			select: {
				id: true,
				startsAt: true,
				endsAt: true,
				allDay: true,
				approvalStatus: true,
				calendar: { select: { requiresApproval: true } },
				resources: { select: { resourceId: true } },
			},
		});
		if (cal) {
			const moved =
				cal.allDay ||
				cal.startsAt.getTime() !== e.startsAt.getTime() ||
				cal.endsAt?.getTime() !== e.endsAt.getTime();
			if (moved && cal.resources.length) {
				const clash = await roomConflicts(
					[{ startsAt: e.startsAt, endsAt: e.endsAt }],
					cal.resources.map((r) => r.resourceId),
					[cal.id],
				);
				if (clash.length) {
					throw new ConflictError(
						`That time clashes with a room booking on the church calendar — ${describeConflict(clash[0], timezone)}. Pick another time, or change the rooms on the calendar event first.`,
					);
				}
			}
			const status = moved
				? statusOnSave({
						requiresApproval: cal.calendar?.requiresApproval ?? false,
						canApprove: can(user, "event.approve"),
						previous: cal.approvalStatus,
					})
				: null;
			await tx.event.update({
				where: { id: cal.id },
				data: {
					name: e.name,
					description: e.description,
					location: e.location,
					startsAt: e.startsAt,
					endsAt: e.endsAt,
					allDay: false,
					...(status ? approvalColumns(status) : {}),
				},
			});
		} else {
			// The calendar event is gone: let go of it.
			await tx.groupEvent.update({
				where: { id: e.id },
				data: { calendarEventId: null },
			});
		}
	}
	await tx.registration.updateMany({
		where: { groupEventId: e.id, deletedAt: null },
		data: {
			name: e.name,
			location: e.location,
			startsAt: e.startsAt,
			endsAt: e.endsAt,
			allDay: false,
		},
	});
	await moveCheckinDates(tx, e.id, before.startsAt, e.startsAt, timezone);
}

/** Check-ins with their own date for this group event follow the new time. */
async function moveCheckinDates(
	tx: Tx,
	groupEventId: string,
	from: Date,
	to: Date,
	timezone: string,
) {
	const own = await tx.checkinEvent.findMany({
		where: { groupEventId, serviceTypeId: null, calendarEventId: null },
		select: { id: true },
	});
	for (const c of own) {
		await tx.checkinEvent.update({
			where: { id: c.id },
			data: { defaultTime: churchTime(to, timezone) },
		});
		if (from.getTime() === to.getTime()) continue;
		const taken = await tx.checkinSession.findUnique({
			where: {
				checkinEventId_startsAt: { checkinEventId: c.id, startsAt: to },
			},
			select: { id: true },
		});
		if (taken) continue;
		await tx.checkinSession.updateMany({
			where: { checkinEventId: c.id, startsAt: from },
			data: { startsAt: to },
		});
	}
}

/** Make sure a check-in with its own date has a session on the group event. */
export async function ensureGroupCheckinSession(
	tx: Tx,
	checkinEventId: string,
	startsAt: Date,
	calendarEventId: string | null,
) {
	await tx.checkinSession.upsert({
		where: { checkinEventId_startsAt: { checkinEventId, startsAt } },
		update: calendarEventId ? { eventId: calendarEventId } : {},
		create: {
			checkinEventId,
			startsAt,
			...(calendarEventId ? { eventId: calendarEventId } : {}),
		},
	});
}

/**
 * The group event just went on the calendar: its registration and
 * check-ins tie to the calendar event too.
 */
export async function tieToCalendar(
	tx: Tx,
	groupEventId: string,
	calendarEventId: string,
	startsAt: Date,
) {
	const reg = await tx.registration.findFirst({
		where: { groupEventId, deletedAt: null, eventId: null },
		select: { id: true },
	});
	if (reg) {
		const taken = await tx.registration.findUnique({
			where: { eventId: calendarEventId },
			select: { id: true },
		});
		if (!taken) {
			await tx.registration.update({
				where: { id: reg.id },
				data: { eventId: calendarEventId },
			});
		}
	}
	const own = await tx.checkinEvent.findMany({
		where: { groupEventId, serviceTypeId: null, calendarEventId: null },
		select: { id: true },
	});
	for (const c of own) {
		await tx.checkinEvent.update({
			where: { id: c.id },
			data: { calendarEventId },
		});
		await tx.checkinSession.updateMany({
			where: { checkinEventId: c.id, startsAt, eventId: null },
			data: { eventId: calendarEventId },
		});
	}
}

/** A calendar event was edited or moved: carry it back to its group event. */
export async function carryFromCalendar(tx: Tx, calendarEventId: string) {
	const g = await tx.groupEvent.findFirst({
		where: { calendarEventId, deletedAt: null },
		select: { id: true, startsAt: true, endsAt: true },
	});
	if (!g) return;
	const e = await tx.event.findUnique({
		where: { id: calendarEventId },
		select: {
			name: true,
			description: true,
			location: true,
			startsAt: true,
			endsAt: true,
		},
	});
	if (!e) return;
	const length = g.endsAt.getTime() - g.startsAt.getTime();
	const endsAt =
		e.endsAt && e.endsAt > e.startsAt
			? e.endsAt
			: new Date(e.startsAt.getTime() + length);
	await tx.groupEvent.update({
		where: { id: g.id },
		data: {
			name: e.name.slice(0, 120),
			description: e.description,
			location: e.location,
			startsAt: e.startsAt,
			endsAt,
			...(g.startsAt.getTime() !== e.startsAt.getTime()
				? { reminderSentAt: null }
				: {}),
		},
	});
	await tx.registration.updateMany({
		where: { groupEventId: g.id, deletedAt: null },
		data: {
			name: e.name,
			location: e.location,
			startsAt: e.startsAt,
			endsAt,
			allDay: false,
		},
	});
}

/** Calendar events going away (deleted or replaced): group events let go. */
export async function letGoOfCalendar(
	tx: Tx,
	where: Prisma.EventWhereInput,
): Promise<number> {
	const { count } = await tx.groupEvent.updateMany({
		where: { calendarEvent: where },
		data: { calendarEventId: null },
	});
	return count;
}
