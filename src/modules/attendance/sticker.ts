// Sticker check-in from a parent's phone (docs/07 § 138). Server-only.
//
// A parent sticks a pre-printed numbered sticker on their child, scans its
// QR code (→ /k/<number>) and picks which child it's for. The child is
// checked in to their room straight away (no desk, no printer) and the
// sticker number is their pick-up code — shown on the parent's phone and
// matched at the room door or the station's Pick-up screen.
//
// Permission: checkin.precheck, scoped to households where the user is a
// grown-up (the same rule as pre-check). Only events set to "stickers",
// only services that are planned, from 90 minutes before to 90 minutes after
// they start.

import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { fireLater } from "@/modules/workflows/triggers";
import { syncHeadcounts } from "./checkin";
import { suggestRoom } from "./checkin-rules";
import { ensureSession } from "./core";
import { type MyChild, myHouseholds } from "./precheck";
import { dayKeyIn, eventSessions } from "./queries";
import { type CheckinStyle, cleanSticker, stickerOpen } from "./sticker-rules";

const id = z.string().min(1).max(40);

const ROOM_SELECT = {
	id: true,
	name: true,
	minMonths: true,
	maxMonths: true,
	minGrade: true,
	maxGrade: true,
	isActive: true,
} as const;

type OpenStickerSession = {
	eventId: string;
	eventName: string;
	key: string;
	sessionId: string | null;
	startsAt: Date;
	title: string | null;
};

/** Sticker-style services open for scanning right now. */
export async function openStickerSessions(
	now: Date,
): Promise<OpenStickerSession[]> {
	const events = await db.checkinEvent.findMany({
		where: {
			archivedAt: null,
			checkinStyle: "stickers",
			rooms: { some: { isActive: true } },
		},
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			serviceTypeId: true,
			calendarEventId: true,
		},
	});
	const out: OpenStickerSession[] = [];
	for (const e of events) {
		if (!e.serviceTypeId && !e.calendarEventId) continue;
		const rows = await eventSessions(
			e.id,
			new Date(now.getTime() - 3 * 3_600_000),
			new Date(now.getTime() + 3 * 3_600_000),
		);
		for (const r of rows) {
			if (!stickerOpen(r.startsAt, now)) continue;
			out.push({
				eventId: e.id,
				eventName: e.name,
				key: r.key,
				sessionId: r.sessionId,
				startsAt: r.startsAt,
				title: r.title,
			});
		}
	}
	return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

export type StickerKid = {
	personId: string;
	firstName: string;
	roomName: string | null;
	/** Already checked in to this service: with which sticker / code. */
	checkedInWith: string | null;
	pickedUp: boolean;
};

export type StickerService = OpenStickerSession & {
	kids: StickerKid[];
	/** This sticker is already on a child still checked in here. */
	stickerTaken: boolean;
	/** …and that child is one of yours. */
	stickerYours: string | null;
};

export type StickerScreen =
	| { kind: "bad_code" }
	| { kind: "no_record" }
	| { kind: "no_children" }
	| { kind: "closed" }
	| { kind: "ready"; code: string; services: StickerService[] };

export async function getStickerScreen(
	user: AppUser,
	rawCode: string,
	now = new Date(),
): Promise<StickerScreen> {
	const code = cleanSticker(rawCode);
	if (!code) return { kind: "bad_code" };
	if (!user.personId) return { kind: "no_record" };
	const { timezone } = await getChurchPlace();
	const mine = await myHouseholds(user, dayKeyIn(now, timezone));
	if (mine.children.length === 0) return { kind: "no_children" };
	const sessions = await openStickerSessions(now);
	if (sessions.length === 0) return { kind: "closed" };
	const services: StickerService[] = [];
	for (const s of sessions) {
		const rooms = await db.checkinRoom.findMany({
			where: { checkinEventId: s.eventId, isActive: true },
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			select: ROOM_SELECT,
		});
		const day = dayKeyIn(s.startsAt, timezone);
		const rows = s.sessionId
			? await db.checkin.findMany({
					where: { sessionId: s.sessionId },
					select: {
						personId: true,
						pending: true,
						checkedOutAt: true,
						securityCode: true,
						room: { select: { name: true } },
					},
				})
			: [];
		const byPerson = new Map(rows.map((r) => [r.personId, r]));
		const holder = rows.find(
			(r) => r.securityCode === code && !r.checkedOutAt && !r.pending,
		);
		const myIds = new Set(mine.children.map((c) => c.personId));
		services.push({
			...s,
			stickerTaken: Boolean(holder),
			stickerYours:
				holder && myIds.has(holder.personId)
					? (mine.children.find((c) => c.personId === holder.personId)
							?.firstName ?? null)
					: null,
			kids: mine.children.map((c) => {
				const r = byPerson.get(c.personId);
				const live = r && !r.pending ? r : null;
				return {
					personId: c.personId,
					firstName: c.firstName,
					roomName:
						live?.room?.name ?? suggestRoom(rooms, c.birth, day)?.name ?? null,
					checkedInWith: live && !live.checkedOutAt ? live.securityCode : null,
					pickedUp: Boolean(live?.checkedOutAt),
				};
			}),
		});
	}
	return { kind: "ready", code, services };
}

/** Check one child in with one sticker. */
export async function _stickerCheckIn(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ code: string; firstName: string; roomName: string }> {
	const v = z
		.object({
			code: z.string().max(12),
			eventId: id,
			key: z.string().min(3).max(80),
			personId: id,
		})
		.parse(input);
	const code = cleanSticker(v.code);
	if (!code)
		throw new ValidationError(
			"That sticker number isn't right. Try scanning it again.",
		);
	const { timezone } = await getChurchPlace();
	const mine = await myHouseholds(user, dayKeyIn(now, timezone));
	const child: MyChild | undefined = mine.children.find(
		(c) => c.personId === v.personId,
	);
	if (!child)
		throw new ForbiddenError("You can only check in your own children.");
	const h = mine.households.find((x) => x.id === child.householdId);
	requirePermission(user, "checkin.precheck", {
		householdId: child.householdId,
		adultPersonIds: h?.adultPersonIds ?? [],
	});
	const session = (await openStickerSessions(now)).find(
		(s) => s.eventId === v.eventId && s.key === v.key,
	);
	if (!session)
		throw new ValidationError(
			"Sticker check-in isn't open for that service right now. Check in at the kids desk.",
		);
	const event = await db.checkinEvent.findUniqueOrThrow({
		where: { id: v.eventId },
		select: { id: true, serviceTypeId: true, calendarEventId: true },
	});
	const rooms = await db.checkinRoom.findMany({
		where: { checkinEventId: event.id, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: ROOM_SELECT,
	});
	const room = suggestRoom(
		rooms,
		child.birth,
		dayKeyIn(session.startsAt, timezone),
	);
	if (!room)
		throw new ValidationError(
			`${child.firstName} needs to be checked in at the kids desk (no room for their age).`,
		);

	const result = await db.$transaction(async (tx) => {
		const sessionId = await ensureSession(tx, event, session.key, timezone);
		await tx.$queryRaw`SELECT id FROM checkin_sessions WHERE id = ${sessionId} FOR UPDATE`;
		const clash = await tx.checkin.findFirst({
			where: {
				sessionId,
				securityCode: code,
				checkedOutAt: null,
				pending: false,
				personId: { not: child.personId },
			},
			select: { id: true },
		});
		if (clash)
			throw new ValidationError(
				"That sticker is already on another child. Grab a new sticker and scan it.",
			);
		const existing = await tx.checkin.findUnique({
			where: { sessionId_personId: { sessionId, personId: child.personId } },
			select: { pending: true, checkedOutAt: true, securityCode: true },
		});
		if (
			existing &&
			!existing.pending &&
			!existing.checkedOutAt &&
			existing.securityCode !== code
		) {
			throw new ValidationError(
				`${child.firstName} is already checked in with ${existing.securityCode}.`,
			);
		}
		const data = {
			roomId: room.id,
			householdId: child.householdId,
			securityCode: code,
			stickerCode: code,
			checkedInAt: now,
			checkedInByUserId: user.id,
			checkedOutAt: null,
			checkedOutByUserId: null,
			pending: false,
		};
		await tx.checkin.upsert({
			where: { sessionId_personId: { sessionId, personId: child.personId } },
			update: data,
			create: { sessionId, personId: child.personId, ...data },
		});
		await syncHeadcounts(tx, sessionId, event.id);
		return { code, firstName: child.firstName, roomName: room.name };
	});
	fireLater({
		kind: "first_checkin",
		childIds: [child.personId],
		householdId: child.householdId,
	});
	return result;
}

/** Printer labels or stickers, per check-in event (attendance.manage). */
export async function _setCheckinStyle(
	user: AppUser,
	input: unknown,
): Promise<{ style: CheckinStyle }> {
	requirePermission(user, "attendance.manage");
	const v = z
		.object({ eventId: id, style: z.enum(["printer", "stickers"]) })
		.parse(input);
	const e = await db.checkinEvent.findUnique({
		where: { id: v.eventId },
		select: { id: true, checkinStyle: true },
	});
	if (!e) throw new NotFoundError("That check-in isn't here.");
	if (e.checkinStyle !== v.style) {
		await db.checkinEvent.update({
			where: { id: e.id },
			data: { checkinStyle: v.style },
		});
		await audit({
			actorUserId: user.id,
			action: "checkin.style_changed",
			entityType: "CheckinEvent",
			entityId: e.id,
			metadata: { from: e.checkinStyle, to: v.style },
		});
	}
	return { style: v.style };
}
