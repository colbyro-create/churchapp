// Check-ins → People (docs/07 § 73): who was checked in, how often and when
// last — mainly kids and youth. Server-only.
//
// Permissions: attendance.view + people.read_minors (admins + staff). Kids'
// names are never listed for volunteers or leaders.

import "server-only";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { dayKeyIn } from "./queries";

export const PEOPLE_RANGES = [
	{ value: "30", label: "Last 30 days" },
	{ value: "90", label: "Last 3 months" },
	{ value: "180", label: "Last 6 months" },
	{ value: "365", label: "Last 12 months" },
] as const;

export type PeopleRange = (typeof PEOPLE_RANGES)[number]["value"];

export function canSeeCheckinPeople(user: AppUser): boolean {
	return can(user, "attendance.view") && can(user, "people.read_minors");
}

export type CheckinPersonRow = {
	personId: string;
	name: string;
	times: number;
	firstDay: string;
	lastDay: string;
	rooms: string[];
	events: string[];
	/** First check-in ever falls inside the range. */
	isNew: boolean;
};

export type CheckinPeople = {
	rows: CheckinPersonRow[];
	/** Services with check-ins in the range (for "x of y"). */
	services: number;
	events: { id: string; name: string }[];
};

export async function checkinPeople(
	user: AppUser,
	opts: { days: number; eventId?: string | null; q?: string },
	now = new Date(),
): Promise<CheckinPeople> {
	if (!canSeeCheckinPeople(user))
		throw new ForbiddenError("Only admins and staff can see this list.");
	const since = new Date(now.getTime() - opts.days * 86_400_000);
	const eventFilter = opts.eventId ? { checkinEventId: opts.eventId } : {};
	const q = (opts.q ?? "").trim().slice(0, 60);
	const [rows, sessions, events, { timezone }] = await Promise.all([
		db.checkin.findMany({
			where: {
				pending: false,
				session: { startsAt: { gte: since, lte: now }, ...eventFilter },
				person: {
					deletedAt: null,
					...(q
						? {
								OR: [
									{ firstName: { contains: q, mode: "insensitive" } },
									{ lastName: { contains: q, mode: "insensitive" } },
									{ nickname: { contains: q, mode: "insensitive" } },
								],
							}
						: {}),
				},
			},
			select: {
				personId: true,
				sessionId: true,
				person: { select: { firstName: true, nickname: true, lastName: true } },
				room: { select: { name: true } },
				session: {
					select: {
						startsAt: true,
						checkinEvent: { select: { name: true } },
					},
				},
			},
		}),
		db.checkinSession.count({
			where: {
				startsAt: { gte: since, lte: now },
				...eventFilter,
				checkins: { some: { pending: false } },
			},
		}),
		db.checkinEvent.findMany({
			where: { archivedAt: null, rooms: { some: {} } },
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true },
		}),
		getChurchPlace(),
	]);
	const by = new Map<string, CheckinPersonRow & { sessions: Set<string> }>();
	for (const r of rows) {
		const day = dayKeyIn(r.session.startsAt, timezone);
		let p = by.get(r.personId);
		if (!p) {
			p = {
				personId: r.personId,
				name: `${r.person.nickname || r.person.firstName} ${r.person.lastName}`.trim(),
				times: 0,
				firstDay: day,
				lastDay: day,
				rooms: [],
				events: [],
				isNew: false,
				sessions: new Set(),
			};
			by.set(r.personId, p);
		}
		p.sessions.add(r.sessionId);
		if (day < p.firstDay) p.firstDay = day;
		if (day > p.lastDay) p.lastDay = day;
		if (r.room && !p.rooms.includes(r.room.name)) p.rooms.push(r.room.name);
		const ev = r.session.checkinEvent.name;
		if (!p.events.includes(ev)) p.events.push(ev);
	}
	const ids = [...by.keys()];
	const before = ids.length
		? await db.checkin.findMany({
				where: {
					personId: { in: ids },
					pending: false,
					session: { startsAt: { lt: since } },
				},
				distinct: ["personId"],
				select: { personId: true },
			})
		: [];
	const seenBefore = new Set(before.map((b) => b.personId));
	const out: CheckinPersonRow[] = [...by.values()].map(
		({ sessions: s, ...p }) => ({
			...p,
			times: s.size,
			isNew: !seenBefore.has(p.personId),
		}),
	);
	out.sort(
		(a, b) =>
			b.times - a.times ||
			b.lastDay.localeCompare(a.lastDay) ||
			a.name.localeCompare(b.name),
	);
	return { rows: out, services: sessions, events };
}
