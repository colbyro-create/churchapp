// "Featured" on the members app Home (docs/07 § 85). Leaders tick
// "Featured" on a calendar event or a registration; Home shows only those.
// Pure: the page passes in what it loaded.

import type { RegistrationRow } from "@/modules/registrations/queries";
import type { PublicEvent } from "@/modules/sharing/public";

export type FeaturedItem = {
	key: string;
	href: string;
	name: string;
	/** Null: a registration with no date. */
	date: Date | null;
	allDay: boolean;
	color: string;
	imageKey: string | null;
	/** Where a sign-up can be made (or the family is in). */
	registrationId: string | null;
	/** How many of the viewer's family are in (registrations only). */
	mineCount: number;
	/** The event itself, for "Sun 10 AM"-style timing. */
	event: PublicEvent | null;
};

export function pickFeatured(
	events: PublicEvent[],
	registrations: RegistrationRow[],
	now: Date,
	limit = 8,
): FeaturedItem[] {
	const out: FeaturedItem[] = [];
	const seenSeries = new Set<string>();
	const seenRegs = new Set<string>();
	const shownEvents = new Set<string>();
	// Events come in date order: keep only the next date of a repeating one.
	for (const e of events) {
		if (!e.featured) continue;
		if ((e.endsAt ?? e.startsAt) < now) continue;
		if (seenSeries.has(e.seriesId)) continue;
		seenSeries.add(e.seriesId);
		shownEvents.add(e.id);
		if (e.registrationId) seenRegs.add(e.registrationId);
		out.push({
			key: `e:${e.id}`,
			href: e.registrationId
				? `/my/signups/${e.registrationId}`
				: `/my/events/${e.id}`,
			name: e.name,
			date: e.startsAt < now ? now : e.startsAt,
			allDay: e.allDay,
			color: e.color,
			imageKey: e.imageKey,
			registrationId: e.registrationId,
			mineCount: 0,
			event: e,
		});
	}
	// A featured event shows its registration's picture when the event has
	// none (the picture is often added on the registration, docs/07 § 97).
	for (const r of registrations) {
		if (r.archivedAt || !r.imageKey) continue;
		const item = out.find(
			(i) =>
				i.registrationId === r.id ||
				(r.eventId !== null && i.event?.id === r.eventId),
		);
		if (item && !item.imageKey) item.imageKey = r.imageKey;
	}
	for (const r of registrations) {
		if (!r.featured || r.archivedAt) continue;
		if (!r.window.open && r.mineCount === 0) continue;
		// Already shown as its event: open the sign-up and say "You're in".
		const item = out.find(
			(i) =>
				i.registrationId === r.id ||
				(r.eventId !== null && i.event?.id === r.eventId),
		);
		if (item) {
			item.registrationId = r.id;
			item.href = `/my/signups/${r.id}`;
			item.mineCount = r.mineCount;
			continue;
		}
		if (seenRegs.has(r.id) || (r.eventId && shownEvents.has(r.eventId)))
			continue;
		seenRegs.add(r.id);
		out.push({
			key: `r:${r.id}`,
			href: `/my/signups/${r.id}`,
			name: r.eventName,
			date: r.startsAt,
			allDay: r.allDay,
			color: r.color,
			imageKey: r.imageKey,
			registrationId: r.id,
			mineCount: r.mineCount,
			event: null,
		});
	}
	const t = (d: Date | null) => (d ? d.getTime() : Number.POSITIVE_INFINITY);
	return out.sort((a, b) => t(a.date) - t(b.date)).slice(0, limit);
}
