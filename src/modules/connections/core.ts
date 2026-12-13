// Connections (docs/07 § 79): tie a calendar event, a registration, a
// service plan and a check-in together. Shared pieces used inside other
// modules' transactions. Not "use server".

import "server-only";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/**
 * Let a registration go from its calendar event. It keeps the event's
 * name, dates and place as its own (unless it already has its own), so it
 * still makes sense on its own.
 */
export async function detachRegistration(
	tx: Tx,
	registrationId: string,
): Promise<{ eventId: string | null }> {
	const r = await tx.registration.findUnique({
		where: { id: registrationId },
		select: {
			eventId: true,
			name: true,
			location: true,
			startsAt: true,
			event: {
				select: {
					name: true,
					startsAt: true,
					endsAt: true,
					allDay: true,
					location: true,
				},
			},
		},
	});
	if (!r?.eventId || !r.event) return { eventId: null };
	const e = r.event;
	await tx.registration.update({
		where: { id: registrationId },
		data: {
			eventId: null,
			name: r.name?.trim() ? r.name : e.name,
			location: r.location?.trim() ? r.location : e.location,
			...(r.startsAt
				? {}
				: { startsAt: e.startsAt, endsAt: e.endsAt, allDay: e.allDay }),
		},
	});
	return { eventId: r.eventId };
}

/** Before events are deleted: their registrations carry on, on their own. */
export async function detachRegistrationsFrom(
	tx: Tx,
	where: Prisma.EventWhereInput,
): Promise<number> {
	const regs = await tx.registration.findMany({
		where: { deletedAt: null, event: where },
		select: { id: true },
	});
	for (const r of regs) await detachRegistration(tx, r.id);
	return regs.length;
}
