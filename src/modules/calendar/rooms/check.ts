// Database side of room bookings (docs/07 § 30). Server-only helpers used
// by the event actions; the clash rules themselves live in conflicts.ts.

import { ConflictError, ValidationError } from "@/lib/auth/errors";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import {
	type Conflict,
	findConflicts,
	searchWindow,
	type Timing,
} from "./conflicts";

const HOUR = 60 * 60 * 1000;

/** A room is already booked; the person can choose to book anyway. */
export class RoomConflictError extends ConflictError {
	constructor(readonly conflicts: Conflict[]) {
		super(
			conflicts.length === 1
				? `${conflicts[0].resourceName} is already booked then.`
				: "Some rooms are already booked then.",
		);
		this.name = "RoomConflictError";
	}
}

/** One-line summary, e.g. "Fellowship Hall: Youth Night (Jan 6, 7:00 PM)". */
export function describeConflict(c: Conflict, tz: string): string {
	return `${c.resourceName}: ${c.eventName} (${formatInCampusTz(c.startsAt, tz, "datetime").replace(/, \d{4},/, ",")})`;
}

/** Drop duplicates and make sure every id is an active room/item. */
export async function checkResourceIds(ids: string[]): Promise<string[]> {
	const unique = [...new Set(ids)];
	if (!unique.length) return [];
	const found = await db.resource.count({
		where: { id: { in: unique }, isActive: true },
	});
	if (found !== unique.length) {
		throw new ValidationError("That room isn't available any more.", [
			{ path: ["resourceIds"], message: "That room isn't available any more." },
		]);
	}
	return unique;
}

/** Other live events that have any of `resourceIds` booked during `timings`. */
export async function roomConflicts(
	timings: Timing[],
	resourceIds: string[],
	excludeEventIds: string[] = [],
): Promise<Conflict[]> {
	if (!resourceIds.length || !timings.length) return [];
	const { from, to } = searchWindow(timings);
	const rows = await db.eventResource.findMany({
		where: {
			resourceId: { in: resourceIds },
			event: {
				deletedAt: null,
				approvalStatus: { not: "rejected" },
				id: { notIn: excludeEventIds },
				startsAt: { lt: to },
				OR: [
					{ endsAt: { gt: from } },
					{ endsAt: null, startsAt: { gt: new Date(from.getTime() - HOUR) } },
				],
			},
		},
		select: {
			resourceId: true,
			resource: { select: { name: true } },
			event: { select: { id: true, name: true, startsAt: true, endsAt: true } },
		},
		take: 2000,
	});
	return findConflicts(
		timings,
		resourceIds,
		rows.map((r) => ({
			resourceId: r.resourceId,
			resourceName: r.resource.name,
			eventId: r.event.id,
			eventName: r.event.name,
			startsAt: r.event.startsAt,
			endsAt: r.event.endsAt,
		})),
	);
}
