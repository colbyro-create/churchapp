// Group event reads (docs/07 § 39). Only the group, its families and its
// leaders see these — never the church calendar or public pages.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { displayName } from "@/modules/people/display";
import { eventAccess } from "./event-access";
import { attendanceRate, type RsvpCounts, rsvpCounts } from "./events-rules";
import { loadGroupResource } from "./queries";
import { visibleRoster } from "./rules";

export type GroupEventRow = {
	id: string;
	groupId: string;
	name: string;
	startsAt: Date;
	endsAt: Date;
	location: string | null;
	canceled: boolean;
	askRsvp: boolean;
	allowGuests: boolean;
	rsvp: RsvpCounts;
	/** Null until attendance is taken. */
	present: number | null;
	visitorCount: number;
};

const rowSelect = {
	id: true,
	groupId: true,
	name: true,
	startsAt: true,
	endsAt: true,
	location: true,
	canceledAt: true,
	askRsvp: true,
	allowGuests: true,
	visitorCount: true,
	attendanceTakenAt: true,
	rsvps: { select: { response: true, guests: true } },
	attendance: { where: { attended: true }, select: { id: true } },
} as const;

function toRow(e: {
	id: string;
	groupId: string;
	name: string;
	startsAt: Date;
	endsAt: Date;
	location: string | null;
	canceledAt: Date | null;
	askRsvp: boolean;
	allowGuests: boolean;
	visitorCount: number;
	attendanceTakenAt: Date | null;
	rsvps: { response: "yes" | "maybe" | "no"; guests: number }[];
	attendance: { id: string }[];
}): GroupEventRow {
	return {
		id: e.id,
		groupId: e.groupId,
		name: e.name,
		startsAt: e.startsAt,
		endsAt: e.endsAt,
		location: e.location,
		canceled: e.canceledAt !== null,
		askRsvp: e.askRsvp,
		allowGuests: e.allowGuests,
		rsvp: rsvpCounts(e.rsvps),
		present: e.attendanceTakenAt ? e.attendance.length : null,
		visitorCount: e.visitorCount,
	};
}

/** Upcoming (ends in the future) and recent past events. Null = no access. */
export async function listGroupEvents(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<{
	upcoming: GroupEventRow[];
	past: GroupEventRow[];
	canLead: boolean;
} | null> {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) return null;
	const access = await eventAccess(user, loaded.resource, now);
	if (!access.see) return null;
	const [upcoming, past] = await Promise.all([
		db.groupEvent.findMany({
			where: { groupId, deletedAt: null, endsAt: { gte: now } },
			orderBy: { startsAt: "asc" },
			take: 50,
			select: rowSelect,
		}),
		db.groupEvent.findMany({
			where: { groupId, deletedAt: null, endsAt: { lt: now } },
			orderBy: { startsAt: "desc" },
			take: 30,
			select: rowSelect,
		}),
	]);
	return {
		upcoming: upcoming.map(toRow),
		past: past.map(toRow),
		canLead: access.lead,
	};
}

export type EventPersonRow = {
	personId: string;
	name: string;
	isChild: boolean;
	response: "yes" | "maybe" | "no" | null;
	guests: number;
	attended: boolean | null;
};

export type GroupEventDetail = GroupEventRow & {
	description: string | null;
	reminderDaysBefore: number | null;
	attendanceTaken: boolean;
	groupName: string;
	timezone: string;
	canLead: boolean;
	/** Leaders: everyone in the group they may see, with RSVP + attendance. */
	people: EventPersonRow[];
	hiddenChildren: number;
	/** You and your family members who are in the group (for RSVP). */
	mine: {
		personId: string;
		name: string;
		isSelf: boolean;
		response: "yes" | "maybe" | "no" | null;
		guests: number;
	}[];
};

export async function getGroupEvent(
	user: AppUser,
	eventId: string,
	now = new Date(),
): Promise<GroupEventDetail | null> {
	const e = await db.groupEvent.findFirst({
		where: { id: eventId, deletedAt: null, group: { deletedAt: null } },
		select: {
			...rowSelect,
			description: true,
			reminderDaysBefore: true,
			group: { select: { name: true } },
			rsvps: { select: { personId: true, response: true, guests: true } },
			attendance: { select: { personId: true, attended: true } },
		},
	});
	if (!e) return null;
	const loaded = await loadGroupResource(e.groupId);
	if (!loaded) return null;
	const access = await eventAccess(user, loaded.resource, now);
	if (!access.see) return null;
	const { timezone } = await getChurchPlace();
	const rsvpBy = new Map(e.rsvps.map((r) => [r.personId, r]));
	const attBy = new Map(e.attendance.map((a) => [a.personId, a.attended]));

	let people: EventPersonRow[] = [];
	let hiddenChildren = 0;
	if (access.lead) {
		const members = await db.groupMember.findMany({
			where: {
				groupId: e.groupId,
				status: "active",
				person: { deletedAt: null },
			},
			orderBy: [
				{ person: { lastName: "asc" } },
				{ person: { firstName: "asc" } },
			],
			select: {
				person: {
					select: {
						id: true,
						firstName: true,
						nickname: true,
						lastName: true,
						birthdate: true,
						householdId: true,
					},
				},
			},
		});
		const vis = visibleRoster(
			members.map((m) => ({
				personId: m.person.id,
				name: displayName(m.person),
				isChild: isProtectedMinor(m.person.birthdate, now),
				householdId: m.person.householdId,
			})),
			{
				seesMinors: can(user, "people.read_minors"),
				familyPersonIds: access.familyIds,
			},
		);
		hiddenChildren = vis.hiddenChildren;
		people = vis.shown.map((p) => ({
			personId: p.personId,
			name: p.name,
			isChild: p.isChild,
			response: rsvpBy.get(p.personId)?.response ?? null,
			guests: rsvpBy.get(p.personId)?.guests ?? 0,
			attended: attBy.get(p.personId) ?? null,
		}));
	}
	const memberSet = new Set(loaded.resource.memberPersonIds);
	const mine = access.family
		.filter((f) => memberSet.has(f.id))
		.map((f) => ({
			personId: f.id,
			name: f.name,
			isSelf: f.isSelf,
			response: rsvpBy.get(f.id)?.response ?? null,
			guests: rsvpBy.get(f.id)?.guests ?? 0,
		}));

	return {
		...toRow({
			...e,
			attendance: e.attendance
				.filter((a) => a.attended)
				.map((a) => ({ id: a.personId })),
		}),
		description: e.description,
		reminderDaysBefore: e.reminderDaysBefore,
		attendanceTaken: e.attendanceTakenAt !== null,
		groupName: e.group.name,
		timezone,
		canLead: access.lead,
		people,
		hiddenChildren,
		mine,
	};
}

/** Next events across every group you or your family are in (members app). */
export async function listMyGroupEvents(
	user: AppUser,
	now = new Date(),
	take = 6,
): Promise<
	(GroupEventRow & {
		groupName: string;
		myResponse: "yes" | "maybe" | "no" | null;
	})[]
> {
	if (!user.personId) return [];
	const rows = await db.groupEvent.findMany({
		where: {
			deletedAt: null,
			canceledAt: null,
			endsAt: { gte: now },
			group: {
				deletedAt: null,
				members: { some: { personId: user.personId, status: "active" } },
			},
		},
		orderBy: { startsAt: "asc" },
		take,
		select: { ...rowSelect, group: { select: { name: true } } },
	});
	const mine = await db.groupEventRsvp.findMany({
		where: { personId: user.personId, eventId: { in: rows.map((r) => r.id) } },
		select: { eventId: true, response: true },
	});
	const by = new Map(mine.map((m) => [m.eventId, m.response]));
	return rows.map((r) => ({
		...toRow(r),
		groupName: r.group.name,
		myResponse: by.get(r.id) ?? null,
	}));
}

export type AttendanceReport = {
	events: {
		id: string;
		name: string;
		startsAt: Date;
		present: number;
		visitors: number;
		rate: number | null;
	}[];
	/** Average share of the roster that came, over meetings with attendance. */
	averageRate: number | null;
	averagePresent: number | null;
	/** Per person (visible ones): how many of the last meetings they came to. */
	people: { personId: string; name: string; came: number; of: number }[];
	hiddenChildren: number;
};

/** Group → Attendance (leaders): the last 12 meetings with attendance taken. */
export async function getAttendanceReport(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<AttendanceReport | null> {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) return null;
	const access = await eventAccess(user, loaded.resource, now);
	if (!access.lead && !can(user, "group.view")) return null;
	const events = await db.groupEvent.findMany({
		where: { groupId, deletedAt: null, attendanceTakenAt: { not: null } },
		orderBy: { startsAt: "desc" },
		take: 12,
		select: {
			id: true,
			name: true,
			startsAt: true,
			visitorCount: true,
			attendance: { select: { personId: true, attended: true } },
		},
	});
	const members = await db.groupMember.findMany({
		where: { groupId, status: "active", person: { deletedAt: null } },
		select: {
			person: {
				select: {
					id: true,
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
					householdId: true,
				},
			},
		},
	});
	const vis = visibleRoster(
		members.map((m) => ({
			personId: m.person.id,
			name: displayName(m.person),
			isChild: isProtectedMinor(m.person.birthdate, now),
			householdId: m.person.householdId,
		})),
		{
			seesMinors: can(user, "people.read_minors"),
			familyPersonIds: access.familyIds,
		},
	);
	const rows = events.map((e) => {
		const recorded = e.attendance.length;
		const present = e.attendance.filter((a) => a.attended).length;
		return {
			id: e.id,
			name: e.name,
			startsAt: e.startsAt,
			present,
			visitors: e.visitorCount,
			rate: attendanceRate(present, recorded),
		};
	});
	const rated = rows.filter((r) => r.rate !== null);
	return {
		events: rows,
		averageRate: rated.length
			? Math.round(rated.reduce((s, r) => s + (r.rate ?? 0), 0) / rated.length)
			: null,
		averagePresent: rows.length
			? Math.round(
					(rows.reduce((s, r) => s + r.present + r.visitors, 0) / rows.length) *
						10,
				) / 10
			: null,
		people: vis.shown
			.map((p) => {
				const marked = events.filter((e) =>
					e.attendance.some((a) => a.personId === p.personId),
				);
				return {
					personId: p.personId,
					name: p.name,
					came: marked.filter((e) =>
						e.attendance.some((a) => a.personId === p.personId && a.attended),
					).length,
					of: marked.length,
				};
			})
			.sort((a, b) => a.came - b.came || a.name.localeCompare(b.name)),
		hiddenChildren: vis.hiddenChildren,
	};
}
