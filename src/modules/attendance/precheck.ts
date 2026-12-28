// Parent pre-check from the members app (docs/07 § 70). Server-only.
//
// A grown-up in a child's household (checkin.precheck, scoped) can mark
// their children as coming to an upcoming service with kids rooms, from 36
// hours before until an hour after it starts. Pre-checked children are
// "pending": not counted, no tags, can't be picked up — the kids desk
// confirms them on arrival and prints the tags.

import "server-only";
import { z } from "zod";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isChild, syncHeadcounts } from "./checkin";
import {
	freshCode,
	GUARDIAN_ROLES,
	precheckOpen,
	suggestRoom,
} from "./checkin-rules";
import { ensureSession } from "./core";
import { dayKeyIn, eventSessions } from "./queries";

const id = z.string().min(1).max(40);

const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

// ─── My households ──────────────────────────────────────────────────────────

export type MyChild = {
	personId: string;
	firstName: string;
	birth: string | null;
	householdId: string;
};

export type MyHouseholds = {
	households: { id: string; name: string; adultPersonIds: string[] }[];
	children: MyChild[];
};

/** Households where this user is a grown-up, and the children in them. */
export async function myHouseholds(
	user: AppUser,
	today: string,
): Promise<MyHouseholds> {
	if (!user.personId) return { households: [], children: [] };
	const mine = await db.householdMember.findMany({
		where: {
			personId: user.personId,
			role: { in: [...GUARDIAN_ROLES] },
			household: { deletedAt: null },
			person: { deletedAt: null },
		},
		select: { householdId: true, person: { select: { birthdate: true } } },
	});
	// A teen listed as "adult" by mistake is still a child.
	const ids = mine
		.filter((m) => !isChild(m.person, "adult", today))
		.map((m) => m.householdId);
	if (ids.length === 0) return { households: [], children: [] };
	const rows = await db.household.findMany({
		where: { id: { in: ids } },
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
							id: true,
							firstName: true,
							nickname: true,
							birthdate: true,
						},
					},
				},
			},
		},
	});
	const households: MyHouseholds["households"] = [];
	const children: MyChild[] = [];
	const seen = new Set<string>();
	for (const h of rows) {
		const adultPersonIds: string[] = [];
		for (const m of h.memberships) {
			const child = isChild(m.person, m.role, today);
			if (!child && (GUARDIAN_ROLES as readonly string[]).includes(m.role)) {
				adultPersonIds.push(m.person.id);
			}
			if (child && !seen.has(m.person.id)) {
				seen.add(m.person.id);
				children.push({
					personId: m.person.id,
					firstName: m.person.nickname || m.person.firstName,
					birth: dayOf(m.person.birthdate),
					householdId: h.id,
				});
			}
		}
		const resource = { householdId: h.id, adultPersonIds };
		if (can(user, "checkin.precheck", resource)) {
			households.push({ id: h.id, name: h.name, adultPersonIds });
		}
	}
	const allowed = new Set(households.map((h) => h.id));
	return {
		households,
		children: children
			.filter((c) => allowed.has(c.householdId))
			.sort((a, b) => a.firstName.localeCompare(b.firstName)),
	};
}

// ─── Open services ──────────────────────────────────────────────────────────

type OpenSession = {
	eventId: string;
	eventName: string;
	/** "printer" | "stickers" (docs/07 § 138). */
	style: string;
	key: string;
	sessionId: string | null;
	startsAt: Date;
	title: string | null;
};

/** Services with kids rooms that are open for pre-check right now. */
async function openSessions(now: Date): Promise<OpenSession[]> {
	const events = await db.checkinEvent.findMany({
		where: { archivedAt: null, rooms: { some: { isActive: true } } },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			serviceTypeId: true,
			calendarEventId: true,
			checkinStyle: true,
		},
	});
	const out: OpenSession[] = [];
	for (const e of events) {
		// Only services that are planned (a plan or a calendar date); events
		// counted "by date" have no set dates to pre-check for.
		if (!e.serviceTypeId && !e.calendarEventId) continue;
		const rows = await eventSessions(
			e.id,
			new Date(now.getTime() - 2 * 3_600_000),
			new Date(now.getTime() + 37 * 3_600_000),
		);
		for (const r of rows) {
			if (!precheckOpen(r.startsAt, now)) continue;
			out.push({
				eventId: e.id,
				eventName: e.name,
				style: e.checkinStyle,
				key: r.key,
				sessionId: r.sessionId,
				startsAt: r.startsAt,
				title: r.title,
			});
		}
	}
	return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

// ─── Screen ─────────────────────────────────────────────────────────────────

export type PrecheckKid = {
	personId: string;
	firstName: string;
	householdId: string;
	roomId: string | null;
	roomName: string | null;
	status: "none" | "pending" | "here" | "out";
	code: string | null;
};

export type PrecheckService = {
	eventId: string;
	eventName: string;
	style: string;
	key: string;
	sessionId: string | null;
	startsAt: Date;
	title: string | null;
	kids: PrecheckKid[];
};

export type PrecheckScreen = {
	hasRecord: boolean;
	hasChildren: boolean;
	services: PrecheckService[];
};

export async function getMyPrecheck(
	user: AppUser,
	now = new Date(),
): Promise<PrecheckScreen> {
	if (!user.personId)
		return { hasRecord: false, hasChildren: false, services: [] };
	const { timezone } = await getChurchPlace();
	const today = dayKeyIn(now, timezone);
	const mine = await myHouseholds(user, today);
	if (mine.children.length === 0)
		return { hasRecord: true, hasChildren: false, services: [] };
	const sessions = await openSessions(now);
	const services: PrecheckService[] = [];
	for (const s of sessions) {
		const rooms = await db.checkinRoom.findMany({
			where: { checkinEventId: s.eventId, isActive: true },
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			select: {
				id: true,
				name: true,
				minMonths: true,
				maxMonths: true,
				minGrade: true,
				maxGrade: true,
				isActive: true,
			},
		});
		const day = dayKeyIn(s.startsAt, timezone);
		const existing = s.sessionId
			? await db.checkin.findMany({
					where: {
						sessionId: s.sessionId,
						personId: { in: mine.children.map((c) => c.personId) },
					},
					select: {
						personId: true,
						pending: true,
						checkedOutAt: true,
						securityCode: true,
						room: { select: { id: true, name: true } },
					},
				})
			: [];
		const byPerson = new Map(existing.map((c) => [c.personId, c]));
		services.push({
			...s,
			kids: mine.children.map((c) => {
				const e = byPerson.get(c.personId);
				const room = e?.room ?? suggestRoom(rooms, c.birth, day);
				return {
					personId: c.personId,
					firstName: c.firstName,
					householdId: c.householdId,
					roomId: room?.id ?? null,
					roomName: room?.name ?? null,
					status: !e
						? "none"
						: e.pending
							? "pending"
							: e.checkedOutAt
								? "out"
								: "here",
					code: e ? e.securityCode : null,
				};
			}),
		});
	}
	return { hasRecord: true, hasChildren: true, services };
}

// ─── Pre-check / cancel ─────────────────────────────────────────────────────

export async function _precheck(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ codes: string[]; count: number }> {
	const v = z
		.object({
			eventId: id,
			key: z.string().min(3).max(80),
			personIds: z.array(id).min(1, "Tick at least one child.").max(20),
		})
		.parse(input);
	const { timezone } = await getChurchPlace();
	const today = dayKeyIn(now, timezone);
	const mine = await myHouseholds(user, today);
	const kids = new Map(mine.children.map((c) => [c.personId, c]));
	const picked = [...new Set(v.personIds)].map((pid) => kids.get(pid));
	if (picked.some((c) => !c)) {
		// Not this user's child (or not a child at all).
		throw new ForbiddenError("You can only pre-check your own children.");
	}
	const children = picked as MyChild[];
	for (const hid of new Set(children.map((c) => c.householdId))) {
		const h = mine.households.find((x) => x.id === hid);
		requirePermission(user, "checkin.precheck", {
			householdId: hid,
			adultPersonIds: h?.adultPersonIds ?? [],
		});
	}
	const session = (await openSessions(now)).find(
		(s) => s.eventId === v.eventId && s.key === v.key,
	);
	if (!session)
		throw new ValidationError(
			"Pre-check isn't open for that service. Check in at the kids desk.",
		);
	const event = await db.checkinEvent.findUniqueOrThrow({
		where: { id: v.eventId },
		select: { id: true, serviceTypeId: true, calendarEventId: true },
	});
	const rooms = await db.checkinRoom.findMany({
		where: { checkinEventId: event.id, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: {
			id: true,
			name: true,
			minMonths: true,
			maxMonths: true,
			minGrade: true,
			maxGrade: true,
			isActive: true,
		},
	});
	const day = dayKeyIn(session.startsAt, timezone);
	const roomFor = new Map<string, string>();
	for (const c of children) {
		const r = suggestRoom(rooms, c.birth, day);
		if (!r)
			throw new ValidationError(
				`${c.firstName} needs to be checked in at the kids desk (no room for their age).`,
			);
		roomFor.set(c.personId, r.id);
	}

	return db.$transaction(async (tx) => {
		const sessionId = await ensureSession(tx, event, session.key, timezone);
		await tx.$queryRaw`SELECT id FROM checkin_sessions WHERE id = ${sessionId} FOR UPDATE`;
		const active = await tx.checkin.findMany({
			where: { sessionId, checkedOutAt: null },
			select: { securityCode: true, householdId: true },
		});
		const inUse = new Set(active.map((c) => c.securityCode));
		const existing = new Map(
			(
				await tx.checkin.findMany({
					where: {
						sessionId,
						personId: { in: children.map((c) => c.personId) },
					},
					select: { personId: true, pending: true },
				})
			).map((c) => [c.personId, c]),
		);
		const codes = new Set<string>();
		let count = 0;
		for (const hid of new Set(children.map((c) => c.householdId))) {
			let code = active.find((c) => c.householdId === hid)?.securityCode;
			if (!code) {
				code = freshCode(inUse);
				inUse.add(code);
			}
			for (const c of children.filter((k) => k.householdId === hid)) {
				const e = existing.get(c.personId);
				if (e && !e.pending) continue; // already at the desk
				const data = {
					roomId: roomFor.get(c.personId) ?? null,
					householdId: hid,
					securityCode: code,
					pending: true,
					precheckedAt: new Date(),
					precheckedByUserId: user.id,
				};
				await tx.checkin.upsert({
					where: { sessionId_personId: { sessionId, personId: c.personId } },
					update: data,
					create: { sessionId, personId: c.personId, ...data },
				});
				codes.add(code);
				count++;
			}
		}
		if (count === 0)
			throw new ValidationError("Those children are already checked in.");
		return { codes: [...codes], count };
	});
}

export async function _cancelPrecheck(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ count: number }> {
	const v = z.object({ sessionId: id }).parse(input);
	const { timezone } = await getChurchPlace();
	const mine = await myHouseholds(user, dayKeyIn(now, timezone));
	if (mine.households.length === 0)
		throw new ForbiddenError("You can only change your own children.");
	for (const h of mine.households) {
		requirePermission(user, "checkin.precheck", {
			householdId: h.id,
			adultPersonIds: h.adultPersonIds,
		});
	}
	const s = await db.checkinSession.findUnique({
		where: { id: v.sessionId },
		select: { id: true, checkinEventId: true },
	});
	if (!s) throw new NotFoundError("That service isn't here.");
	return db.$transaction(async (tx) => {
		const r = await tx.checkin.deleteMany({
			where: {
				sessionId: s.id,
				pending: true,
				personId: { in: mine.children.map((c) => c.personId) },
			},
		});
		await syncHeadcounts(tx, s.id, s.checkinEventId);
		return { count: r.count };
	});
}
