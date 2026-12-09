// Room / equipment clashes (docs/07 § 30). Pure; unit-tested.
// We warn rather than block: two groups can share a big room on purpose.

const HOUR = 60 * 60 * 1000;

export type Timing = { startsAt: Date; endsAt: Date | null };

export type Booking = Timing & {
	eventId: string;
	eventName: string;
	resourceId: string;
	resourceName: string;
};

export type Conflict = {
	eventId: string;
	eventName: string;
	resourceName: string;
	startsAt: Date;
};

/** An event with no end time holds its rooms for an hour. */
export function endOf(t: Timing): Date {
	return t.endsAt ?? new Date(t.startsAt.getTime() + HOUR);
}

export function overlaps(a: Timing, b: Timing): boolean {
	return a.startsAt < endOf(b) && b.startsAt < endOf(a);
}

/** Earliest start and latest end of `timings` (to narrow the search). */
export function searchWindow(timings: Timing[]): { from: Date; to: Date } {
	return {
		from: new Date(Math.min(...timings.map((t) => t.startsAt.getTime()))),
		to: new Date(Math.max(...timings.map((t) => endOf(t).getTime()))),
	};
}

/** Bookings of the same rooms that overlap any of `timings`, earliest first. */
export function findConflicts(
	timings: Timing[],
	resourceIds: string[],
	bookings: Booking[],
): Conflict[] {
	const wanted = new Set(resourceIds);
	const seen = new Set<string>();
	const out: Conflict[] = [];
	for (const b of bookings) {
		if (!wanted.has(b.resourceId)) continue;
		const key = `${b.eventId}:${b.resourceId}`;
		if (seen.has(key)) continue;
		if (timings.some((t) => overlaps(t, b))) {
			seen.add(key);
			out.push({
				eventId: b.eventId,
				eventName: b.eventName,
				resourceName: b.resourceName,
				startsAt: b.startsAt,
			});
		}
	}
	return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
