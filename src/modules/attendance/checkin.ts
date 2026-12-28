// Kids check-in (docs/07 § 69). Server-only reads + changes; wrapped by
// checkin-actions.ts.
//
//   • Running a station (find a family, check in/out, tags, room lists)
//     → checkin.run
//   • Rooms (settings) → attendance.manage
//
// Privacy: a station only shows the family that was searched for (adults'
// names, children's first names, ages and rooms) and room lists as first
// name + last initial. No birthdays, addresses, notes or phone numbers.

import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { medicalForCheckin } from "@/modules/medical/queries";
import { fireLater } from "@/modules/workflows/triggers";
import {
	ageInMonths,
	ageInYears,
	CHILD_MAX_AGE,
	cleanCode,
	freshCode,
	gradeFor,
	gradeLabel,
	parseFamilySearch,
	type RoomRule,
	roomRuleText,
	shortName,
	suggestRoom,
} from "./checkin-rules";
import { ensureSession } from "./core";
import { dayKeyIn, eventSessions } from "./queries";
import { parseSessionKey } from "./sessions";
import {
	asCheckinStyle,
	type CheckinStyle,
	cleanSticker,
} from "./sticker-rules";

const id = z.string().min(1).max(40);

function dayOf(d: Date | null): string | null {
	return d ? d.toISOString().slice(0, 10) : null;
}

// ─── Events + today's session ───────────────────────────────────────────────

export type StationEvent = { id: string; name: string; rooms: number };

/** Check-in events with at least one room turned on. */
export async function stationEvents(user: AppUser): Promise<StationEvent[]> {
	requirePermission(user, "checkin.run");
	const rows = await db.checkinEvent.findMany({
		where: { archivedAt: null, rooms: { some: { isActive: true } } },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			_count: { select: { rooms: { where: { isActive: true } } } },
		},
	});
	return rows.map((r) => ({ id: r.id, name: r.name, rooms: r._count.rooms }));
}

export type TodaySession = {
	/** Session key (s_ / p_ / e_ / d_) to check in against. */
	key: string;
	sessionId: string | null;
	startsAt: Date;
	title: string | null;
	day: string;
	/**
	 * No service set up for check-ins today (the event follows Services plans
	 * or calendar dates and none today has check-ins on). docs/07 § 71.
	 */
	closed: boolean;
};

/**
 * Today's time for this event: today's plan or calendar date nearest to now,
 * or (an event with dates by hand only) today at the event's usual time.
 */
export async function todaySession(
	checkinEventId: string,
	now = new Date(),
): Promise<TodaySession> {
	const { timezone } = await getChurchPlace();
	const day = dayKeyIn(now, timezone);
	const rows = (
		await eventSessions(
			checkinEventId,
			new Date(now.getTime() - 36 * 3_600_000),
			new Date(now.getTime() + 36 * 3_600_000),
		)
	).filter((r) => dayKeyIn(r.startsAt, timezone) === day);
	const nearest = rows.sort(
		(a, b) =>
			Math.abs(a.startsAt.getTime() - now.getTime()) -
			Math.abs(b.startsAt.getTime() - now.getTime()),
	)[0];
	if (nearest) {
		return {
			key: nearest.key,
			sessionId: nearest.sessionId,
			startsAt: nearest.startsAt,
			title: nearest.title,
			day,
			closed: false,
		};
	}
	const e = await db.checkinEvent.findUnique({
		where: { id: checkinEventId },
		select: { defaultTime: true, serviceTypeId: true, calendarEventId: true },
	});
	const linked = Boolean(e?.serviceTypeId || e?.calendarEventId);
	const time = e?.defaultTime ?? "09:00";
	const startsAt = fromCampusLocal(`${day}T${time}`, timezone);
	const stored = await db.checkinSession.findUnique({
		where: { checkinEventId_startsAt: { checkinEventId, startsAt } },
		select: { id: true },
	});
	return {
		key: stored ? `s_${stored.id}` : `d_${day}_${time.replace(":", "")}`,
		sessionId: stored?.id ?? null,
		startsAt,
		title: null,
		day,
		closed: linked && !stored,
	};
}

// ─── Rooms ──────────────────────────────────────────────────────────────────

export type RoomRow = RoomRule & {
	categoryId: string | null;
	categoryName: string | null;
	capacity: number | null;
	sortOrder: number;
	ruleText: string;
};

async function eventRooms(checkinEventId: string): Promise<RoomRow[]> {
	const rooms = await db.checkinRoom.findMany({
		where: { checkinEventId },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: {
			id: true,
			name: true,
			minMonths: true,
			maxMonths: true,
			minGrade: true,
			maxGrade: true,
			isActive: true,
			categoryId: true,
			capacity: true,
			sortOrder: true,
			category: { select: { name: true } },
		},
	});
	return rooms.map(({ category, ...r }) => ({
		...r,
		categoryName: category?.name ?? null,
		ruleText: roomRuleText(r),
	}));
}

/** Rooms for the event settings page. */
export async function listRooms(
	user: AppUser,
	checkinEventId: string,
): Promise<RoomRow[]> {
	requirePermission(user, "attendance.view");
	return eventRooms(checkinEventId);
}

// ─── Station home ───────────────────────────────────────────────────────────

export type StationRoom = RoomRow & { here: number; total: number };

export type Station = {
	event: { id: string; name: string };
	session: TodaySession;
	rooms: StationRoom[];
	/** Families a parent pre-checked in the members app, not at the desk yet. */
	prechecked: { householdId: string; name: string; children: number }[];
};

export async function getStation(
	user: AppUser,
	checkinEventId: string,
): Promise<Station> {
	requirePermission(user, "checkin.run");
	const event = await db.checkinEvent.findFirst({
		where: { id: checkinEventId, archivedAt: null },
		select: { id: true, name: true },
	});
	if (!event) throw new NotFoundError("That check-in isn't here.");
	const session = await todaySession(event.id);
	const rooms = await eventRooms(event.id);
	const counts = session.sessionId
		? await db.checkin.groupBy({
				by: ["roomId"],
				where: { sessionId: session.sessionId, pending: false },
				_count: { _all: true },
			})
		: [];
	const here = session.sessionId
		? await db.checkin.groupBy({
				by: ["roomId"],
				where: {
					sessionId: session.sessionId,
					checkedOutAt: null,
					pending: false,
				},
				_count: { _all: true },
			})
		: [];
	const pendingRows = session.sessionId
		? await db.checkin.findMany({
				where: { sessionId: session.sessionId, pending: true },
				select: { householdId: true },
			})
		: [];
	const pendingByHousehold = new Map<string, number>();
	for (const r of pendingRows) {
		if (!r.householdId) continue;
		pendingByHousehold.set(
			r.householdId,
			(pendingByHousehold.get(r.householdId) ?? 0) + 1,
		);
	}
	const pendingHouseholds = pendingByHousehold.size
		? await db.household.findMany({
				where: { id: { in: [...pendingByHousehold.keys()] } },
				orderBy: { name: "asc" },
				select: { id: true, name: true },
			})
		: [];
	const total = new Map(counts.map((c) => [c.roomId, c._count._all]));
	const inRoom = new Map(here.map((c) => [c.roomId, c._count._all]));
	return {
		event,
		session,
		prechecked: pendingHouseholds.map((h) => ({
			householdId: h.id,
			name: h.name,
			children: pendingByHousehold.get(h.id) ?? 0,
		})),
		rooms: rooms
			.filter((r) => r.isActive)
			.map((r) => ({
				...r,
				here: inRoom.get(r.id) ?? 0,
				total: total.get(r.id) ?? 0,
			})),
	};
}

// ─── Family search ──────────────────────────────────────────────────────────

export type FamilyHit = {
	householdId: string;
	name: string;
	adults: string[];
	children: string[];
};

export function isChild(
	p: { birthdate: Date | null },
	role: string | null,
	today: string,
): boolean {
	const b = dayOf(p.birthdate);
	if (b) return ageInYears(b, today) <= CHILD_MAX_AGE;
	return role === "child";
}

export async function searchFamilies(
	user: AppUser,
	raw: unknown,
): Promise<FamilyHit[]> {
	requirePermission(user, "checkin.run");
	const q = parseFamilySearch(raw);
	if (!q) return [];
	let personIds: string[] = [];
	if (q.kind === "phone") {
		const rows = await db.$queryRaw<{ id: string }[]>`
			SELECT id FROM people
			WHERE deleted_at IS NULL
			  AND phone IS NOT NULL
			  AND regexp_replace(phone, '[^0-9]', '', 'g') LIKE ${`%${q.digits}`}
			LIMIT 30`;
		personIds = rows.map((r) => r.id);
	} else {
		const rows = await db.person.findMany({
			where: {
				deletedAt: null,
				lastName: { startsWith: q.text, mode: "insensitive" },
			},
			select: { id: true },
			take: 60,
		});
		personIds = rows.map((r) => r.id);
	}
	if (personIds.length === 0) return [];
	const memberships = await db.householdMember.findMany({
		where: {
			personId: { in: personIds },
			household: { deletedAt: null },
		},
		select: { householdId: true },
	});
	const householdIds = [...new Set(memberships.map((m) => m.householdId))];
	if (householdIds.length === 0) return [];
	const { timezone } = await getChurchPlace();
	const today = dayKeyIn(new Date(), timezone);
	const households = await db.household.findMany({
		where: { id: { in: householdIds.slice(0, 12) } },
		orderBy: { name: "asc" },
		select: {
			id: true,
			name: true,
			memberships: {
				where: { person: { deletedAt: null } },
				select: {
					role: true,
					person: {
						select: {
							firstName: true,
							nickname: true,
							lastName: true,
							birthdate: true,
						},
					},
				},
			},
		},
	});
	return households.map((h) => {
		const adults: string[] = [];
		const children: string[] = [];
		for (const m of h.memberships) {
			const first = m.person.nickname || m.person.firstName;
			if (isChild(m.person, m.role, today)) children.push(first);
			else adults.push(`${first} ${m.person.lastName}`.trim());
		}
		return { householdId: h.id, name: h.name, adults, children };
	});
}

// ─── One family ─────────────────────────────────────────────────────────────

export type FamilyChild = {
	personId: string;
	firstName: string;
	lastName: string;
	ageText: string | null;
	/** Allergies / medical notes, for the volunteer checking this child in. */
	medical: string | null;
	suggestedRoomId: string | null;
	checkedIn: {
		roomId: string | null;
		roomName: string | null;
		code: string;
		out: boolean;
		/** Pre-checked from the members app, not at the desk yet. */
		pending: boolean;
	} | null;
};

export type Family = {
	householdId: string;
	name: string;
	adults: string[];
	children: FamilyChild[];
	rooms: RoomRow[];
	session: TodaySession;
	activeCode: string | null;
	/** "printer" | "stickers" (docs/07 § 138). */
	style: CheckinStyle;
};

function ageText(birth: string | null, today: string): string | null {
	if (!birth) return null;
	const months = ageInMonths(birth, today);
	if (months < 0) return null;
	const grade = gradeFor(birth, today);
	if (months < 24) return `${months} mo`;
	const years = `${Math.floor(months / 12)} yrs`;
	return grade >= -1 ? `${years} · ${gradeLabel(grade)}` : years;
}

export async function getFamily(
	user: AppUser,
	checkinEventId: string,
	householdId: string,
): Promise<Family> {
	requirePermission(user, "checkin.run");
	const event = await db.checkinEvent.findFirst({
		where: { id: checkinEventId, archivedAt: null },
		select: { id: true, checkinStyle: true },
	});
	if (!event) throw new NotFoundError("That check-in isn't here.");
	const h = await db.household.findFirst({
		where: { id: householdId, deletedAt: null },
		select: {
			id: true,
			name: true,
			memberships: {
				where: { person: { deletedAt: null } },
				select: {
					role: true,
					person: {
						select: {
							id: true,
							firstName: true,
							nickname: true,
							lastName: true,
							birthdate: true,
						},
					},
				},
			},
		},
	});
	if (!h) throw new NotFoundError("That family isn't here.");
	const session = await todaySession(event.id);
	const rooms = (await eventRooms(event.id)).filter((r) => r.isActive);
	const existing = session.sessionId
		? await db.checkin.findMany({
				where: {
					sessionId: session.sessionId,
					personId: { in: h.memberships.map((m) => m.person.id) },
				},
				select: {
					personId: true,
					securityCode: true,
					stickerCode: true,
					checkedOutAt: true,
					pending: true,
					roomId: true,
					room: { select: { name: true } },
				},
			})
		: [];
	const byPerson = new Map(existing.map((c) => [c.personId, c]));
	const medical = await medicalForCheckin(
		h.memberships
			.filter((m) => isChild(m.person, m.role, session.day))
			.map((m) => m.person.id),
	);
	const adults: string[] = [];
	const children: FamilyChild[] = [];
	for (const m of h.memberships) {
		const p = m.person;
		const first = p.nickname || p.firstName;
		if (!isChild(p, m.role, session.day)) {
			adults.push(`${first} ${p.lastName}`.trim());
			continue;
		}
		const birth = dayOf(p.birthdate);
		const c = byPerson.get(p.id);
		children.push({
			personId: p.id,
			firstName: first,
			lastName: p.lastName,
			ageText: ageText(birth, session.day),
			medical: medical.get(p.id) ?? null,
			suggestedRoomId:
				(c?.pending && c.roomId && rooms.some((r) => r.id === c.roomId)
					? c.roomId
					: null) ??
				suggestRoom(rooms, birth, session.day)?.id ??
				null,
			checkedIn: c
				? {
						roomId: c.roomId,
						roomName: c.room?.name ?? null,
						code: c.securityCode,
						out: c.checkedOutAt !== null,
						pending: c.pending,
					}
				: null,
		});
	}
	children.sort((a, b) => a.firstName.localeCompare(b.firstName));
	const activeCode =
		existing.find(
			(c) => c.checkedOutAt === null && !c.pending && c.stickerCode === null,
		)?.securityCode ?? null;
	return {
		householdId: h.id,
		name: h.name,
		adults,
		children,
		rooms,
		session,
		activeCode,
		style: asCheckinStyle(event.checkinStyle),
	};
}

// ─── Check in ───────────────────────────────────────────────────────────────

const checkInSchema = z.object({
	eventId: id,
	householdId: id,
	key: z.string().min(3).max(80),
	picks: z
		.array(
			z.object({
				personId: id,
				roomId: id,
				// Sticker check-in (§ 138): the number on this child's sticker.
				sticker: z.string().max(12).optional(),
			}),
		)
		.min(1, "Tick at least one child.")
		.max(20),
});

/** Re-count each room-linked headcount group from check-ins (in a tx). */
export async function syncHeadcounts(
	tx: Prisma.TransactionClient,
	sessionId: string,
	checkinEventId: string,
): Promise<void> {
	const rooms = await tx.checkinRoom.findMany({
		where: { checkinEventId, categoryId: { not: null } },
		select: { id: true, categoryId: true },
	});
	const byCategory = new Map<string, string[]>();
	for (const r of rooms) {
		if (!r.categoryId) continue;
		byCategory.set(r.categoryId, [
			...(byCategory.get(r.categoryId) ?? []),
			r.id,
		]);
	}
	for (const [categoryId, roomIds] of byCategory) {
		const total = await tx.checkin.count({
			where: { sessionId, roomId: { in: roomIds }, pending: false },
		});
		if (total === 0) {
			await tx.headcount.deleteMany({
				where: { sessionId, categoryId, fromCheckins: true },
			});
			continue;
		}
		await tx.headcount.upsert({
			where: { sessionId_categoryId: { sessionId, categoryId } },
			update: { total, fromCheckins: true, updatedByUserId: null },
			create: { sessionId, categoryId, total, fromCheckins: true },
		});
	}
}

export async function _checkIn(
	user: AppUser,
	input: unknown,
): Promise<{ sessionId: string; code: string; stickers: boolean }> {
	requirePermission(user, "checkin.run");
	const v = checkInSchema.parse(input);
	if (new Set(v.picks.map((p) => p.personId)).size !== v.picks.length)
		throw new ValidationError("Each child only once.");
	const event = await db.checkinEvent.findFirst({
		where: { id: v.eventId, archivedAt: null },
		select: { id: true, serviceTypeId: true, calendarEventId: true },
	});
	if (!event) throw new NotFoundError("That check-in isn't here.");
	const { timezone } = await getChurchPlace();
	const today = dayKeyIn(new Date(), timezone);
	// Children must belong to this household.
	const members = await db.householdMember.findMany({
		where: {
			householdId: v.householdId,
			household: { deletedAt: null },
			personId: { in: v.picks.map((p) => p.personId) },
			person: { deletedAt: null },
		},
		select: {
			personId: true,
			role: true,
			person: { select: { birthdate: true } },
		},
	});
	const kids = new Set(
		members
			.filter((m) => isChild(m.person, m.role, today))
			.map((m) => m.personId),
	);
	if (v.picks.some((p) => !kids.has(p.personId)))
		throw new ValidationError(
			"Only children in this family can be checked in.",
		);
	const rooms = await db.checkinRoom.findMany({
		where: {
			checkinEventId: event.id,
			isActive: true,
			id: { in: v.picks.map((p) => p.roomId) },
		},
		select: { id: true },
	});
	const roomIds = new Set(rooms.map((r) => r.id));
	if (v.picks.some((p) => !roomIds.has(p.roomId)))
		throw new ValidationError("Pick a room for each child.");
	// Only today's (or an already stored) session.
	const key = parseSessionKey(v.key);
	if (key?.kind === "date" && key.day !== today)
		throw new ValidationError("Check-in is only open for today.");
	if (key?.kind === "date" && (event.serviceTypeId || event.calendarEventId))
		throw new ValidationError(
			"There's no service with check-ins on today. Turn check-ins on from the plan in Services.",
		);

	// Sticker numbers typed at the desk: each must be a real sticker number
	// and used once.
	const stickers = new Map<string, string>();
	for (const p of v.picks) {
		if (!p.sticker?.trim()) continue;
		const c = cleanSticker(p.sticker);
		if (!c)
			throw new ValidationError(
				"A sticker number is 4 digits, like 4827. Check the number and try again.",
			);
		if ([...stickers.values()].includes(c))
			throw new ValidationError("Use a different sticker for each child.");
		stickers.set(p.personId, c);
	}

	const result = await db.$transaction(async (tx) => {
		const sessionId = await ensureSession(tx, event, v.key, timezone);
		const s = await tx.checkinSession.findUniqueOrThrow({
			where: { id: sessionId },
			select: { startsAt: true },
		});
		if (dayKeyIn(s.startsAt, timezone) !== today)
			throw new ValidationError("Check-in is only open for today.");
		await tx.$queryRaw`SELECT id FROM checkin_sessions WHERE id = ${sessionId} FOR UPDATE`;
		const active = await tx.checkin.findMany({
			// Pending (pre-checked) rows included: the parent was given that code.
			where: { sessionId, checkedOutAt: null },
			select: {
				securityCode: true,
				householdId: true,
				personId: true,
				stickerCode: true,
			},
		});
		for (const [personId, c] of stickers) {
			if (active.some((a) => a.securityCode === c && a.personId !== personId))
				throw new ValidationError(
					`Sticker ${c} is already on another child. Use a new sticker.`,
				);
		}
		// Children without a sticker share the family's printed code.
		const familyCode =
			active.find(
				(c) => c.householdId === v.householdId && c.stickerCode === null,
			)?.securityCode ??
			freshCode(
				new Set([...active.map((c) => c.securityCode), ...stickers.values()]),
			);
		for (const p of v.picks) {
			const sticker = stickers.get(p.personId) ?? null;
			const code = sticker ?? familyCode;
			await tx.checkin.upsert({
				where: { sessionId_personId: { sessionId, personId: p.personId } },
				update: {
					roomId: p.roomId,
					householdId: v.householdId,
					securityCode: code,
					stickerCode: sticker,
					checkedInAt: new Date(),
					checkedInByUserId: user.id,
					checkedOutAt: null,
					checkedOutByUserId: null,
					pending: false,
				},
				create: {
					sessionId,
					personId: p.personId,
					roomId: p.roomId,
					householdId: v.householdId,
					securityCode: code,
					stickerCode: sticker,
					checkedInByUserId: user.id,
				},
			});
		}
		await syncHeadcounts(tx, sessionId, event.id);
		const allStickers = v.picks.every((p) => stickers.has(p.personId));
		return {
			sessionId,
			code: allStickers ? [...stickers.values()].join("-") : familyCode,
			stickers: allStickers,
		};
	});
	// "A child is checked in for the first time" automations (docs/07 § 124).
	fireLater({
		kind: "first_checkin",
		childIds: v.picks.map((p) => p.personId),
		householdId: v.householdId,
	});
	return result;
}

// ─── Tags ───────────────────────────────────────────────────────────────────

export type TagSet = {
	eventName: string;
	day: string;
	code: string;
	familyName: string | null;
	children: {
		firstName: string;
		lastName: string;
		room: string | null;
		/** Allergies / medical notes for the tag. */
		medical: string | null;
	}[];
};

export async function getTags(
	user: AppUser,
	checkinEventId: string,
	sessionId: string,
	rawCode: unknown,
): Promise<TagSet> {
	requirePermission(user, "checkin.run");
	const code = cleanCode(rawCode);
	if (!code) throw new NotFoundError("That code isn't here.");
	const s = await db.checkinSession.findFirst({
		where: { id: sessionId, checkinEventId },
		select: { startsAt: true, checkinEvent: { select: { name: true } } },
	});
	if (!s) throw new NotFoundError("That check-in isn't here.");
	const rows = await db.checkin.findMany({
		where: {
			sessionId,
			securityCode: code,
			checkedOutAt: null,
			pending: false,
		},
		orderBy: { checkedInAt: "asc" },
		select: {
			householdId: true,
			personId: true,
			person: { select: { firstName: true, nickname: true, lastName: true } },
			room: { select: { name: true } },
		},
	});
	if (rows.length === 0)
		throw new NotFoundError("Nobody is checked in with that code.");
	const hh = rows[0]?.householdId
		? await db.household.findUnique({
				where: { id: rows[0].householdId },
				select: { name: true },
			})
		: null;
	const { timezone } = await getChurchPlace();
	const medical = await medicalForCheckin(rows.map((r) => r.personId));
	return {
		eventName: s.checkinEvent.name,
		day: dayKeyIn(s.startsAt, timezone),
		code,
		familyName: hh?.name ?? null,
		children: rows.map((r) => ({
			firstName: r.person.nickname || r.person.firstName,
			lastName: r.person.lastName,
			room: r.room?.name ?? null,
			medical: medical.get(r.personId) ?? null,
		})),
	};
}

// ─── Pick-up + rooms ────────────────────────────────────────────────────────

export type PickupRow = {
	id: string;
	name: string;
	room: string | null;
	checkedInAt: Date;
	out: boolean;
};

export async function pickupList(
	user: AppUser,
	checkinEventId: string,
	rawCode: unknown,
): Promise<{ code: string; rows: PickupRow[] } | null> {
	requirePermission(user, "checkin.run");
	const code = cleanCode(rawCode);
	if (!code) return null;
	const session = await todaySession(checkinEventId);
	if (!session.sessionId) return { code, rows: [] };
	const rows = await db.checkin.findMany({
		where: { sessionId: session.sessionId, securityCode: code, pending: false },
		orderBy: { checkedInAt: "asc" },
		select: {
			id: true,
			checkedInAt: true,
			checkedOutAt: true,
			person: { select: { firstName: true, nickname: true, lastName: true } },
			room: { select: { name: true } },
		},
	});
	return {
		code,
		rows: rows.map((r) => ({
			id: r.id,
			name: `${r.person.nickname || r.person.firstName} ${r.person.lastName}`.trim(),
			room: r.room?.name ?? null,
			checkedInAt: r.checkedInAt,
			out: r.checkedOutAt !== null,
		})),
	};
}

export type RosterRow = {
	id: string;
	name: string;
	code: string;
	checkedInAt: Date;
	checkedOutAt: Date | null;
};

export async function roomRosters(
	user: AppUser,
	checkinEventId: string,
): Promise<{
	session: TodaySession;
	rooms: { id: string | null; name: string; rows: RosterRow[] }[];
}> {
	requirePermission(user, "checkin.run");
	const session = await todaySession(checkinEventId);
	const rooms = (await eventRooms(checkinEventId)).filter((r) => r.isActive);
	const rows = session.sessionId
		? await db.checkin.findMany({
				where: { sessionId: session.sessionId, pending: false },
				orderBy: { checkedInAt: "asc" },
				select: {
					id: true,
					roomId: true,
					securityCode: true,
					checkedInAt: true,
					checkedOutAt: true,
					person: {
						select: { firstName: true, nickname: true, lastName: true },
					},
				},
			})
		: [];
	const toRow = (r: (typeof rows)[number]): RosterRow => ({
		id: r.id,
		name: shortName(r.person.nickname || r.person.firstName, r.person.lastName),
		code: r.securityCode,
		checkedInAt: r.checkedInAt,
		checkedOutAt: r.checkedOutAt,
	});
	const out = rooms.map((room) => ({
		id: room.id as string | null,
		name: room.name,
		rows: rows.filter((r) => r.roomId === room.id).map(toRow),
	}));
	const known = new Set(rooms.map((r) => r.id));
	const other = rows.filter((r) => !r.roomId || !known.has(r.roomId));
	if (other.length)
		out.push({ id: null, name: "Other", rows: other.map(toRow) });
	return { session, rooms: out };
}

export async function _checkOut(
	user: AppUser,
	input: unknown,
): Promise<{ count: number }> {
	requirePermission(user, "checkin.run");
	const v = z
		.object({
			eventId: id,
			ids: z.array(id).min(1, "Tick who's leaving.").max(20),
		})
		.parse(input);
	const session = await todaySession(v.eventId);
	if (!session.sessionId)
		throw new NotFoundError("Nobody is checked in today.");
	const r = await db.checkin.updateMany({
		where: {
			id: { in: v.ids },
			sessionId: session.sessionId,
			checkedOutAt: null,
			pending: false,
		},
		data: { checkedOutAt: new Date(), checkedOutByUserId: user.id },
	});
	return { count: r.count };
}

/** Take back a check-in made by mistake (today only). */
export async function _undoCheckin(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "checkin.run");
	const v = z.object({ eventId: id, checkinId: id }).parse(input);
	const session = await todaySession(v.eventId);
	if (!session.sessionId) throw new NotFoundError("That check-in isn't here.");
	const sid = session.sessionId;
	await db.$transaction(async (tx) => {
		const r = await tx.checkin.deleteMany({
			where: { id: v.checkinId, sessionId: sid },
		});
		if (r.count === 0) throw new NotFoundError("That check-in isn't here.");
		await syncHeadcounts(tx, sid, v.eventId);
	});
}

// ─── New family at the station ──────────────────────────────────────────────

const personName = z
	.string()
	.trim()
	.min(1, "Fill in every name.")
	.max(60, "Keep names under 60 characters.");

const newFamilySchema = z.object({
	parentFirst: personName,
	parentLast: personName,
	phone: z
		.string()
		.trim()
		.refine(
			(p) => p.replace(/\D/g, "").length >= 10,
			"Type a phone number with area code.",
		)
		.transform((p) => p.slice(0, 30)),
	kids: z
		.array(
			z.object({
				firstName: personName,
				lastName: z.string().trim().max(60).optional(),
				birthdate: z
					.string()
					.regex(/^\d{4}-\d{2}-\d{2}$/, "Add each child's birthday."),
			}),
		)
		.min(1, "Add at least one child.")
		.max(8),
});

export async function _addFamily(
	user: AppUser,
	input: unknown,
): Promise<{ householdId: string }> {
	requirePermission(user, "checkin.run");
	const v = newFamilySchema.parse(input);
	const { timezone } = await getChurchPlace();
	const today = dayKeyIn(new Date(), timezone);
	for (const k of v.kids) {
		const m = ageInMonths(k.birthdate, today);
		if (Number.isNaN(m) || m < 0)
			throw new ValidationError(`Check ${k.firstName}'s birthday.`);
		if (ageInYears(k.birthdate, today) > CHILD_MAX_AGE)
			throw new ValidationError(`${k.firstName} is over 18.`);
	}
	const campus =
		(await db.campus.findFirst({
			where: { isDefault: true },
			select: { id: true },
		})) ??
		(await db.campus.findFirstOrThrow({
			where: { isActive: true },
			select: { id: true },
		}));
	const visitor = await db.membershipStatus.findFirst({
		where: { name: "Visitor", isActive: true },
		select: { id: true },
	});
	const { householdId, parentId } = await db.$transaction(async (tx) => {
		const base = {
			campusId: campus.id,
			membershipStatusId: visitor?.id ?? null,
			createdVia: "checkin",
		};
		const parent = await tx.person.create({
			data: {
				...base,
				firstName: v.parentFirst,
				lastName: v.parentLast,
				phone: v.phone,
			},
			select: { id: true },
		});
		const h = await tx.household.create({
			data: {
				name: `${v.parentLast} Household`,
				campusId: campus.id,
				primaryPersonId: parent.id,
			},
			select: { id: true },
		});
		await tx.householdMember.create({
			data: { householdId: h.id, personId: parent.id, role: "head" },
		});
		await tx.person.update({
			where: { id: parent.id },
			data: { householdId: h.id },
		});
		for (const k of v.kids) {
			const child = await tx.person.create({
				data: {
					...base,
					firstName: k.firstName,
					lastName: k.lastName || v.parentLast,
					birthdate: new Date(`${k.birthdate}T00:00:00Z`),
					householdId: h.id,
				},
				select: { id: true },
			});
			await tx.householdMember.create({
				data: { householdId: h.id, personId: child.id, role: "child" },
			});
		}
		return { householdId: h.id, parentId: parent.id };
	});
	// "Someone new signs up" automations (docs/07 § 124) — the grown-up only.
	fireLater({ kind: "new_profile", personIds: [parentId] });
	await audit({
		actorUserId: user.id,
		action: "checkin.family_added",
		entityType: "Household",
		entityId: householdId,
		metadata: { children: v.kids.length },
	});
	return { householdId };
}

// ─── Room settings (attendance.manage) ──────────────────────────────────────

const optInt = (min: number, max: number) =>
	z
		.union([z.literal(""), z.coerce.number().int().min(min).max(max)])
		.optional()
		.transform((v) => (v === "" || v === undefined ? null : v));

const roomSchema = z
	.object({
		name: z
			.string()
			.trim()
			.min(1, "Give the room a name.")
			.max(60, "Keep the name under 60 characters."),
		/** Ages are typed in years (and optional months) on the form. */
		minMonths: optInt(0, 240),
		maxMonths: optInt(0, 240),
		minGrade: optInt(-1, 12),
		maxGrade: optInt(-1, 12),
		categoryId: z
			.string()
			.max(40)
			.optional()
			.transform((v) => v || null),
		capacity: optInt(1, 999),
	})
	.superRefine((v, ctx) => {
		if (
			v.minMonths !== null &&
			v.maxMonths !== null &&
			v.minMonths > v.maxMonths
		)
			ctx.addIssue({
				code: "custom",
				message: "The youngest age is above the oldest.",
			});
		if (v.minGrade !== null && v.maxGrade !== null && v.minGrade > v.maxGrade)
			ctx.addIssue({
				code: "custom",
				message: "The first grade is above the last.",
			});
	});

async function checkCategory(
	checkinEventId: string,
	categoryId: string | null,
) {
	if (!categoryId) return;
	const c = await db.attendanceCategory.findFirst({
		where: { id: categoryId, checkinEventId },
		select: { id: true },
	});
	if (!c) throw new ValidationError("Pick a headcount group from this event.");
}

export async function _addRoom(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "attendance.manage");
	const { eventId, ...rest } = z
		.object({ eventId: id })
		.passthrough()
		.parse(input);
	const v = roomSchema.parse(rest);
	const event = await db.checkinEvent.findUnique({
		where: { id: eventId },
		select: { id: true, _count: { select: { rooms: true } } },
	});
	if (!event) throw new NotFoundError("That event isn't here.");
	if (event._count.rooms >= 20)
		throw new ConflictError("20 rooms is the most.");
	await checkCategory(event.id, v.categoryId);
	try {
		const r = await db.checkinRoom.create({
			data: { ...v, checkinEventId: event.id, sortOrder: event._count.rooms },
			select: { id: true },
		});
		await audit({
			actorUserId: user.id,
			action: "checkin.room_added",
			entityType: "CheckinRoom",
			entityId: r.id,
			metadata: { name: v.name },
		});
		return r;
	} catch (e) {
		if (e instanceof Prisma.PrismaClientKnownRequestError)
			throw new ConflictError("Couldn't add that room.");
		throw e;
	}
}

export async function _updateRoom(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const { roomId, isActive, ...rest } = z
		.object({ roomId: id, isActive: z.enum(["on", "off"]).optional() })
		.passthrough()
		.parse(input);
	const room = await db.checkinRoom.findUnique({
		where: { id: roomId },
		select: { id: true, checkinEventId: true },
	});
	if (!room) throw new NotFoundError("That room isn't here.");
	if (isActive && Object.keys(rest).length === 0) {
		await db.checkinRoom.update({
			where: { id: room.id },
			data: { isActive: isActive === "on" },
		});
		return;
	}
	const v = roomSchema.parse(rest);
	await checkCategory(room.checkinEventId, v.categoryId);
	await db.checkinRoom.update({ where: { id: room.id }, data: v });
}
