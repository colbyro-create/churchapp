// Registration reads (docs/07 § 31).
// - Sign-up page: anyone signed in with a person record (approved events),
//   or anyone with registration.view.
// - Roster: registration.view. Answers need registration.edit. Children's
//   names and answers are hidden unless the viewer has people.read_minors.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { getPublicEvent, type PublicEvent } from "@/modules/sharing/public";
import { type FamilyMember, familyFor } from "./family";
import {
	type Question,
	signupWindow,
	spotsLeft,
	type WaitingGroup,
	type WindowState,
	waitlistPositions,
} from "./rules";

const personName = (p: {
	firstName: string;
	nickname: string | null;
	lastName: string;
}) => `${p.nickname || p.firstName} ${p.lastName}`.trim();

const eventPick = {
	id: true,
	name: true,
	startsAt: true,
	endsAt: true,
	allDay: true,
	location: true,
	description: true,
	approvalStatus: true,
	deletedAt: true,
	imageKey: true,
	calendar: { select: { name: true, color: true } },
} as const;

type Counted = { confirmed: number; waitlisted: number };

async function countsFor(ids: string[]): Promise<Map<string, Counted>> {
	const out = new Map<string, Counted>();
	if (!ids.length) return out;
	const rows = await db.registrant.groupBy({
		by: ["registrationId", "status"],
		where: {
			registrationId: { in: ids },
			status: { in: ["confirmed", "waitlisted"] },
		},
		_count: { _all: true },
	});
	for (const r of rows) {
		const c = out.get(r.registrationId) ?? { confirmed: 0, waitlisted: 0 };
		if (r.status === "confirmed") c.confirmed = r._count._all;
		else c.waitlisted = r._count._all;
		out.set(r.registrationId, c);
	}
	return out;
}

function windowOf(
	r: {
		isClosed: boolean;
		opensAt: Date | null;
		closesAt: Date | null;
	},
	e: { startsAt: Date; approvalStatus: string },
	now: Date,
): WindowState {
	return signupWindow(
		{
			isClosed: r.isClosed,
			opensAt: r.opensAt,
			closesAt: r.closesAt,
			eventStartsAt: e.startsAt,
			eventApproved: e.approvalStatus === "approved",
		},
		now,
	);
}

async function lineFor(registrationId: string) {
	const waiting = await db.registrant.findMany({
		where: { registrationId, status: "waitlisted" },
		select: { groupId: true, queuedAt: true, createdAt: true },
	});
	const groups = new Map<string, WaitingGroup>();
	for (const w of waiting) {
		const g = groups.get(w.groupId);
		if (g) g.size++;
		else
			groups.set(w.groupId, {
				groupId: w.groupId,
				size: 1,
				queuedAt: w.queuedAt ?? w.createdAt,
			});
	}
	return waitlistPositions([...groups.values()]);
}

// ─── Sign-up page ──────────────────────────────────────────────────────────

export type MySignup = {
	registrantId: string;
	personId: string;
	name: string;
	status: "confirmed" | "waitlisted";
	/** Place in line when waitlisted. */
	position: number | null;
};

export type SignupPage = {
	id: string;
	event: {
		id: string;
		name: string;
		startsAt: Date;
		endsAt: Date | null;
		allDay: boolean;
		location: string | null;
		description: string | null;
		calendarName: string;
		color: string;
		/** Event graphic object key (docs/07 § 36). */
		imageKey: string | null;
	};
	capacity: number | null;
	spotsLeft: number | null;
	confirmed: number;
	waitlisted: number;
	waitlistEnabled: boolean;
	mode: "person" | "family";
	costCents: number | null;
	instructions: string | null;
	opensAt: Date | null;
	closesAt: Date | null;
	isClosed: boolean;
	window: WindowState;
	questions: Question[];
	/** People this user may sign up (self + household they're a grown-up in). */
	family: FamilyMember[];
	/** Of those, who's already in. */
	mine: MySignup[];
};

const FALLBACK = { name: "Events", color: "#0197B2" };

export async function getSignupPage(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<SignupPage | null> {
	const leader = can(user, "registration.view");
	if (!leader && !user.personId) return null;
	const r = await db.registration.findFirst({
		where: { id, deletedAt: null },
		include: {
			event: { select: eventPick },
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: {
					id: true,
					label: true,
					kind: true,
					options: true,
					required: true,
				},
			},
		},
	});
	if (!r || r.event.deletedAt) return null;
	// Not-yet-approved / turned-down events stay with leaders.
	if (!leader && r.event.approvalStatus !== "approved") return null;
	const c = (await countsFor([r.id])).get(r.id) ?? {
		confirmed: 0,
		waitlisted: 0,
	};
	const family = await familyFor(user.personId, now);
	const rows = family.length
		? await db.registrant.findMany({
				where: {
					registrationId: r.id,
					personId: { in: family.map((m) => m.id) },
					status: { in: ["confirmed", "waitlisted"] },
				},
				select: { id: true, personId: true, status: true, groupId: true },
			})
		: [];
	const line = rows.some((x) => x.status === "waitlisted")
		? await lineFor(r.id)
		: new Map<string, number>();
	const names = new Map(family.map((m) => [m.id, m.name]));
	const cal = r.event.calendar ?? FALLBACK;
	return {
		id: r.id,
		event: {
			id: r.event.id,
			name: r.event.name,
			startsAt: r.event.startsAt,
			endsAt: r.event.endsAt,
			allDay: r.event.allDay,
			location: r.event.location,
			description: r.event.description,
			calendarName: cal.name,
			color: cal.color,
			imageKey: r.event.imageKey,
		},
		capacity: r.capacity,
		spotsLeft: spotsLeft(r.capacity, c.confirmed),
		confirmed: c.confirmed,
		waitlisted: c.waitlisted,
		waitlistEnabled: r.waitlistEnabled,
		mode: r.mode,
		costCents: r.costCents,
		instructions: r.instructions,
		opensAt: r.opensAt,
		closesAt: r.closesAt,
		isClosed: r.isClosed,
		window: windowOf(r, r.event, now),
		questions: r.questions,
		family,
		mine: rows.map((x) => ({
			registrantId: x.id,
			personId: x.personId,
			name: names.get(x.personId) ?? "",
			status: x.status as "confirmed" | "waitlisted",
			position:
				x.status === "waitlisted" ? (line.get(x.groupId) ?? null) : null,
		})),
	};
}

// ─── On the calendar event page ────────────────────────────────────────────

export type EventSignups = {
	id: string;
	capacity: number | null;
	confirmed: number;
	waitlisted: number;
	spotsLeft: number | null;
	window: WindowState;
};

/** The sign-up card on an event. Null when the event takes no sign-ups. */
export async function getEventSignups(
	eventId: string,
	now = new Date(),
): Promise<EventSignups | null> {
	const r = await db.registration.findFirst({
		where: { eventId, deletedAt: null },
		select: {
			id: true,
			capacity: true,
			isClosed: true,
			opensAt: true,
			closesAt: true,
			event: { select: { startsAt: true, approvalStatus: true } },
		},
	});
	if (!r) return null;
	const c = (await countsFor([r.id])).get(r.id) ?? {
		confirmed: 0,
		waitlisted: 0,
	};
	return {
		id: r.id,
		capacity: r.capacity,
		...c,
		spotsLeft: spotsLeft(r.capacity, c.confirmed),
		window: windowOf(r, r.event, now),
	};
}

/** A sign-up as a guest sees it (/signup/[id]): only on public events. */
export type GuestSignupPage = {
	id: string;
	event: PublicEvent;
	spotsLeft: number | null;
	waitlistEnabled: boolean;
	costCents: number | null;
	instructions: string | null;
	window: WindowState;
	questions: Question[];
};

export async function getGuestSignupPage(
	id: string,
	now = new Date(),
): Promise<GuestSignupPage | null> {
	const r = await db.registration.findFirst({
		where: { id, deletedAt: null },
		include: {
			event: { select: { id: true, startsAt: true, approvalStatus: true } },
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: {
					id: true,
					label: true,
					kind: true,
					options: true,
					required: true,
				},
			},
		},
	});
	if (!r) return null;
	const event = await getPublicEvent(r.event.id);
	if (!event) return null;
	const c = (await countsFor([r.id])).get(r.id) ?? {
		confirmed: 0,
		waitlisted: 0,
	};
	return {
		id: r.id,
		event,
		spotsLeft: spotsLeft(r.capacity, c.confirmed),
		waitlistEnabled: r.waitlistEnabled,
		costCents: r.costCents,
		instructions: r.instructions,
		window: windowOf(r, r.event, now),
		questions: r.questions,
	};
}

// ─── Lists ─────────────────────────────────────────────────────────────────

export type RegistrationRow = {
	id: string;
	eventId: string;
	eventName: string;
	startsAt: Date;
	allDay: boolean;
	color: string;
	/** Event graphic object key (docs/07 § 36). */
	imageKey: string | null;
	capacity: number | null;
	confirmed: number;
	waitlisted: number;
	spotsLeft: number | null;
	window: WindowState;
	/** How many of this user's family are in. */
	mineCount: number;
};

/**
 * Upcoming sign-ups. Leaders (registration.view) see all, including closed
 * and pending ones; everyone else sees approved events that are open or
 * that their family is in.
 */
export async function listRegistrations(
	user: AppUser,
	now = new Date(),
): Promise<RegistrationRow[]> {
	const leader = can(user, "registration.view");
	if (!leader && !user.personId) return [];
	const since = new Date(now.getTime() - 24 * 3600 * 1000);
	const regs = await db.registration.findMany({
		where: {
			deletedAt: null,
			event: {
				deletedAt: null,
				startsAt: { gte: since },
				...(leader
					? { approvalStatus: { not: "rejected" } }
					: { approvalStatus: "approved" }),
			},
		},
		orderBy: { event: { startsAt: "asc" } },
		take: 200,
		select: {
			id: true,
			capacity: true,
			isClosed: true,
			opensAt: true,
			closesAt: true,
			event: {
				select: {
					id: true,
					name: true,
					startsAt: true,
					allDay: true,
					approvalStatus: true,
					imageKey: true,
					calendar: { select: { color: true } },
				},
			},
		},
	});
	const counts = await countsFor(regs.map((r) => r.id));
	const family = await familyFor(user.personId, now);
	const mine = family.length
		? await db.registrant.groupBy({
				by: ["registrationId"],
				where: {
					registrationId: { in: regs.map((r) => r.id) },
					personId: { in: family.map((m) => m.id) },
					status: { in: ["confirmed", "waitlisted"] },
				},
				_count: { _all: true },
			})
		: [];
	const mineBy = new Map(mine.map((m) => [m.registrationId, m._count._all]));
	return regs
		.map((r) => {
			const c = counts.get(r.id) ?? { confirmed: 0, waitlisted: 0 };
			return {
				id: r.id,
				eventId: r.event.id,
				eventName: r.event.name,
				startsAt: r.event.startsAt,
				allDay: r.event.allDay,
				color: r.event.calendar?.color ?? FALLBACK.color,
				imageKey: r.event.imageKey,
				capacity: r.capacity,
				...c,
				spotsLeft: spotsLeft(r.capacity, c.confirmed),
				window: windowOf(r, r.event, now),
				mineCount: mineBy.get(r.id) ?? 0,
			};
		})
		.filter((r) => leader || r.window.open || r.mineCount > 0);
}

// ─── Roster ────────────────────────────────────────────────────────────────

export type RosterRow = {
	id: string;
	personId: string | null;
	/** Hidden for children unless the viewer may see them. */
	name: string;
	hidden: boolean;
	isChild: boolean;
	status: "confirmed" | "waitlisted" | "cancelled";
	position: number | null;
	groupId: string;
	signedUpBy: string;
	signedUpAt: Date;
	/** questionId → answer; empty without registration.edit. */
	answers: Record<string, string>;
};

export type Roster = {
	id: string;
	eventId: string;
	eventName: string;
	startsAt: Date;
	capacity: number | null;
	confirmed: number;
	waitlisted: number;
	questions: Question[];
	showAnswers: boolean;
	rows: RosterRow[];
};

export async function getRoster(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<Roster | null> {
	requirePermission(user, "registration.view");
	const r = await db.registration.findFirst({
		where: { id, deletedAt: null, event: { deletedAt: null } },
		select: {
			id: true,
			capacity: true,
			event: { select: { id: true, name: true, startsAt: true } },
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: {
					id: true,
					label: true,
					kind: true,
					options: true,
					required: true,
				},
			},
		},
	});
	if (!r) return null;
	const showAnswers = can(user, "registration.edit");
	const seeMinors = can(user, "people.read_minors");
	const rows = await db.registrant.findMany({
		where: { registrationId: id },
		orderBy: [{ createdAt: "asc" }],
		select: {
			id: true,
			personId: true,
			status: true,
			groupId: true,
			createdAt: true,
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
			signedUpBy: {
				select: {
					email: true,
					person: {
						select: { firstName: true, nickname: true, lastName: true },
					},
				},
			},
			answers: showAnswers
				? { select: { questionId: true, value: true } }
				: false,
		},
	});
	const line = await lineFor(id);
	const out: RosterRow[] = rows.map((x) => {
		const isChild = isProtectedMinor(x.person.birthdate, now);
		const hidden = isChild && !seeMinors;
		return {
			id: x.id,
			personId: hidden ? null : x.personId,
			name: hidden ? "Child (hidden)" : personName(x.person),
			hidden,
			isChild,
			status: x.status,
			position:
				x.status === "waitlisted" ? (line.get(x.groupId) ?? null) : null,
			groupId: x.groupId,
			signedUpBy: !x.signedUpBy
				? "a guest (no account)"
				: x.signedUpBy.person
					? personName(x.signedUpBy.person)
					: x.signedUpBy.email,
			signedUpAt: x.createdAt,
			answers:
				showAnswers && !hidden && "answers" in x && Array.isArray(x.answers)
					? Object.fromEntries(
							(x.answers as { questionId: string; value: string }[]).map(
								(a) => [a.questionId, a.value],
							),
						)
					: {},
		};
	});
	const order = { confirmed: 0, waitlisted: 1, cancelled: 2 } as const;
	out.sort(
		(a, b) =>
			order[a.status] - order[b.status] ||
			(a.position ?? 0) - (b.position ?? 0) ||
			a.signedUpAt.getTime() - b.signedUpAt.getTime(),
	);
	return {
		id: r.id,
		eventId: r.event.id,
		eventName: r.event.name,
		startsAt: r.event.startsAt,
		capacity: r.capacity,
		confirmed: out.filter((x) => x.status === "confirmed").length,
		waitlisted: out.filter((x) => x.status === "waitlisted").length,
		questions: r.questions,
		showAnswers,
		rows: out,
	};
}

/** Settings form values (registration.manage). */
export async function getRegistrationSettings(user: AppUser, id: string) {
	requirePermission(user, "registration.manage");
	return db.registration.findFirst({
		where: { id, deletedAt: null, event: { deletedAt: null } },
		include: {
			event: {
				select: { id: true, name: true, startsAt: true, approvalStatus: true },
			},
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			},
		},
	});
}

/** People a leader can add (search by name). Children only with read_minors. */
export async function searchPeopleToAdd(
	user: AppUser,
	q: string,
	now = new Date(),
): Promise<{ id: string; name: string }[]> {
	requirePermission(user, "registration.edit");
	const term = q.trim();
	if (term.length < 2) return [];
	const rows = await db.person.findMany({
		where: {
			deletedAt: null,
			OR: [
				{ firstName: { contains: term, mode: "insensitive" } },
				{ lastName: { contains: term, mode: "insensitive" } },
				{ nickname: { contains: term, mode: "insensitive" } },
			],
		},
		orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
		take: 25,
		select: {
			id: true,
			firstName: true,
			nickname: true,
			lastName: true,
			birthdate: true,
		},
	});
	const seeMinors = can(user, "people.read_minors");
	return rows
		.filter((p) => seeMinors || !isProtectedMinor(p.birthdate, now))
		.map((p) => ({ id: p.id, name: personName(p) }));
}
