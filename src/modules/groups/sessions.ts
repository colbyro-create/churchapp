// Group sessions (docs/07 § 141): church-wide terms (Winter Groups, …) that
// groups of chosen types follow. Reads + internal `_verbNoun` changes.
//
// - group.manage: add / change / delete sessions; pick which group types
//   follow them; add the suggested year.
// - group.lead (that group's leader, or group.edit): "not meeting this
//   session"; add the session's weekly meetings to the group's events.
// - group.edit: add meetings for every group in a session at once.
// - Session dates are church calendar info (no people), so the members app
//   reads them without a permission check (like getChurchPlace).

import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { meetingDates } from "./events-rules";
import { churchTodayKey, loadGroupResource } from "./queries";
import {
	type SessionDates,
	SUGGESTED_2027,
	sessionDatesProblem,
	sessionMeetingDays,
	sessionsAround,
	sessionsOverlap,
	sessionWeeks,
	weekOfSession,
} from "./session-rules";

export type SessionRow = SessionDates & { id: string; name: string };

const id = z.string().min(1).max(64);
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const optionalDate = z
	.union([dateKey, z.literal("")])
	.optional()
	.transform((v) => (v ? v : null));

export const saveSessionSchema = z.object({
	id: z
		.union([id, z.literal("")])
		.optional()
		.transform((v) => v || null),
	name: z.string().trim().min(1, "Give the session a name.").max(80),
	startsOn: dateKey,
	endsOn: dateKey,
	signupsOpenOn: optionalDate,
});

const key = (d: Date) => d.toISOString().slice(0, 10);
const asDate = (k: string) => new Date(`${k}T00:00:00.000Z`);

function toRow(s: {
	id: string;
	name: string;
	startsOn: Date;
	endsOn: Date;
	signupsOpenOn: Date | null;
}): SessionRow {
	return {
		id: s.id,
		name: s.name,
		startsOn: key(s.startsOn),
		endsOn: key(s.endsOn),
		signupsOpenOn: s.signupsOpenOn ? key(s.signupsOpenOn) : null,
	};
}

const SESSION_SELECT = {
	id: true,
	name: true,
	startsOn: true,
	endsOn: true,
	signupsOpenOn: true,
} as const;

/** Every live session, oldest first. Church calendar info (no people). */
export async function listSessionRows(): Promise<SessionRow[]> {
	const rows = await db.groupSession.findMany({
		where: { deletedAt: null },
		orderBy: { startsOn: "asc" },
		select: SESSION_SELECT,
	});
	return rows.map(toRow);
}

export type SessionBanner = {
	today: string;
	current: (SessionRow & { week: number; weeks: number }) | null;
	next: SessionRow | null;
	focus: SessionRow | null;
};

/** What the Groups pages show at the top (both apps). */
export async function getSessionBanner(
	now = new Date(),
): Promise<SessionBanner> {
	const [rows, today] = await Promise.all([
		listSessionRows(),
		churchTodayKey(now),
	]);
	const { current, next, focus } = sessionsAround(rows, today);
	return {
		today,
		current: current
			? {
					...current,
					week: weekOfSession(current, today) ?? 1,
					weeks: sessionWeeks(current),
				}
			: null,
		next,
		focus,
	};
}

/**
 * For each group: does it follow sessions (its type does), and which
 * sessions is it skipping. Groups not listed don't follow sessions.
 */
export async function sessionFollowMap(
	groupIds: string[],
): Promise<Map<string, { skipping: Set<string> }>> {
	if (groupIds.length === 0) return new Map();
	const groups = await db.group.findMany({
		where: {
			id: { in: groupIds },
			everyone: false,
			groupType: { usesSessions: true },
		},
		select: { id: true, sessionSkips: { select: { sessionId: true } } },
	});
	return new Map(
		groups.map((g) => [
			g.id,
			{ skipping: new Set(g.sessionSkips.map((s) => s.sessionId)) },
		]),
	);
}

// ─── Leader: the Sessions page ─────────────────────────────────────────────

export type SessionAdminRow = SessionRow & {
	weeks: number;
	status: "later" | "signups" | "running" | "done";
	/** Groups following this session (not taking a break). */
	groupCount: number;
	skipCount: number;
	meetingCount: number;
};

export async function listSessionsForLeaders(
	user: AppUser,
	now = new Date(),
): Promise<{
	sessions: SessionAdminRow[];
	types: { id: string; name: string; usesSessions: boolean }[];
	today: string;
}> {
	requirePermission(user, "group.view");
	const { sessionStatus } = await import("./session-rules");
	const [rows, today, types, followers] = await Promise.all([
		db.groupSession.findMany({
			where: { deletedAt: null },
			orderBy: { startsOn: "asc" },
			select: {
				...SESSION_SELECT,
				_count: {
					select: {
						skips: true,
						events: { where: { deletedAt: null, canceledAt: null } },
					},
				},
			},
		}),
		churchTodayKey(now),
		db.groupType.findMany({
			where: { isActive: true },
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true, usesSessions: true },
		}),
		db.group.count({
			where: {
				deletedAt: null,
				everyone: false,
				groupType: { usesSessions: true },
			},
		}),
	]);
	return {
		today,
		types,
		sessions: rows.map((r) => {
			const row = toRow(r);
			return {
				...row,
				weeks: sessionWeeks(row),
				status: sessionStatus(row, today),
				groupCount: Math.max(0, followers - r._count.skips),
				skipCount: r._count.skips,
				meetingCount: r._count.events,
			};
		}),
	};
}

async function assertNoOverlap(
	dates: Pick<SessionDates, "startsOn" | "endsOn">,
	exceptId: string | null,
) {
	const others = (await listSessionRows()).filter((s) => s.id !== exceptId);
	const clash = others.find((o) => sessionsOverlap(o, dates));
	if (clash) {
		throw new ValidationError(
			`These dates overlap ${clash.name}. Sessions can't share days.`,
		);
	}
}

export async function _saveSession(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = saveSessionSchema.parse(input);
	requirePermission(user, "group.manage");
	const problem = sessionDatesProblem(f);
	if (problem) throw new ValidationError(problem);
	await assertNoOverlap(f, f.id);
	const data = {
		name: f.name,
		startsOn: asDate(f.startsOn),
		endsOn: asDate(f.endsOn),
		signupsOpenOn: f.signupsOpenOn ? asDate(f.signupsOpenOn) : null,
	};
	return db.$transaction(async (tx) => {
		let sessionId: string;
		if (f.id) {
			const found = await tx.groupSession.findFirst({
				where: { id: f.id, deletedAt: null },
				select: { id: true },
			});
			if (!found) throw new NotFoundError("GroupSession", f.id);
			await tx.groupSession.update({ where: { id: f.id }, data });
			sessionId = f.id;
		} else {
			const made = await tx.groupSession.create({
				data: { ...data, createdByUserId: user.id },
				select: { id: true },
			});
			sessionId = made.id;
		}
		await audit(
			{
				actorUserId: user.id,
				action: f.id ? "group.session_updated" : "group.session_created",
				entityType: "GroupSession",
				entityId: sessionId,
				metadata: { name: f.name, startsOn: f.startsOn, endsOn: f.endsOn },
			},
			tx,
		);
		return { id: sessionId };
	});
}

/** Adds Heart City's 2027 sessions, skipping any that overlap one already there. */
export async function _addSuggestedSessions(
	user: AppUser,
): Promise<{ added: number }> {
	requirePermission(user, "group.manage");
	const existing = await listSessionRows();
	let added = 0;
	for (const s of SUGGESTED_2027) {
		if (existing.some((e) => sessionsOverlap(e, s))) continue;
		await _saveSession(user, { ...s, signupsOpenOn: "" });
		added++;
	}
	return { added };
}

export async function _deleteSession(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { sessionId } = z.object({ sessionId: id }).parse(input);
	requirePermission(user, "group.manage");
	await db.$transaction(async (tx) => {
		const { count } = await tx.groupSession.updateMany({
			where: { id: sessionId, deletedAt: null },
			data: { deletedAt: new Date() },
		});
		if (count !== 1) throw new NotFoundError("GroupSession", sessionId);
		await audit(
			{
				actorUserId: user.id,
				action: "group.session_deleted",
				entityType: "GroupSession",
				entityId: sessionId,
			},
			tx,
		);
	});
}

export async function _setSessionTypes(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { typeIds } = z.object({ typeIds: z.array(id).max(100) }).parse(input);
	requirePermission(user, "group.manage");
	await db.$transaction(async (tx) => {
		await tx.groupType.updateMany({
			where: { id: { in: typeIds } },
			data: { usesSessions: true },
		});
		await tx.groupType.updateMany({
			where: { id: { notIn: typeIds } },
			data: { usesSessions: false },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.session_types_changed",
				entityType: "GroupType",
				entityId: "all",
				metadata: { typeIds },
			},
			tx,
		);
	});
}

// ─── One group ─────────────────────────────────────────────────────────────

async function requireSession(sessionId: string) {
	const s = await db.groupSession.findFirst({
		where: { id: sessionId, deletedAt: null },
		select: SESSION_SELECT,
	});
	if (!s) throw new NotFoundError("GroupSession", sessionId);
	return toRow(s);
}

export type GroupSessionPanel = {
	follows: boolean;
	typeName: string | null;
	hasSchedule: boolean;
	sessions: (SessionRow & {
		weeks: number;
		week: number | null;
		skipping: boolean;
		meetingCount: number;
	})[];
};

/** The group page's Sessions card: this session and the ones coming up. */
export async function getGroupSessionPanel(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<GroupSessionPanel | null> {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) return null;
	requirePermission(user, "group.lead", loaded.resource);
	const [g, rows, today] = await Promise.all([
		db.group.findUniqueOrThrow({
			where: { id: groupId },
			select: {
				everyone: true,
				meetsEvery: true,
				meetsDay: true,
				meetsStart: true,
				groupType: { select: { name: true, usesSessions: true } },
				sessionSkips: { select: { sessionId: true } },
				events: {
					where: {
						deletedAt: null,
						canceledAt: null,
						sessionId: { not: null },
					},
					select: { sessionId: true },
				},
			},
		}),
		listSessionRows(),
		churchTodayKey(now),
	]);
	const skipping = new Set(g.sessionSkips.map((s) => s.sessionId));
	const counts = new Map<string, number>();
	for (const e of g.events) {
		if (e.sessionId)
			counts.set(e.sessionId, (counts.get(e.sessionId) ?? 0) + 1);
	}
	return {
		follows: !g.everyone && Boolean(g.groupType?.usesSessions),
		typeName: g.groupType?.name ?? null,
		hasSchedule: Boolean(g.meetsEvery && g.meetsDay !== null && g.meetsStart),
		sessions: rows
			.filter((s) => s.endsOn >= today)
			.slice(0, 3)
			.map((s) => ({
				...s,
				weeks: sessionWeeks(s),
				week: weekOfSession(s, today),
				skipping: skipping.has(s.id),
				meetingCount: counts.get(s.id) ?? 0,
			})),
	};
}

export async function _setGroupSessionSkip(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = z
		.object({ groupId: id, sessionId: id, skip: z.boolean() })
		.parse(input);
	const loaded = await loadGroupResource(f.groupId);
	if (!loaded) throw new NotFoundError("Group", f.groupId);
	requirePermission(user, "group.lead", loaded.resource);
	await requireSession(f.sessionId);
	await db.$transaction(async (tx) => {
		if (f.skip) {
			await tx.groupSessionSkip.upsert({
				where: {
					groupId_sessionId: { groupId: f.groupId, sessionId: f.sessionId },
				},
				create: { groupId: f.groupId, sessionId: f.sessionId },
				update: {},
			});
		} else {
			await tx.groupSessionSkip.deleteMany({
				where: { groupId: f.groupId, sessionId: f.sessionId },
			});
		}
		await audit(
			{
				actorUserId: user.id,
				action: f.skip ? "group.session_skipped" : "group.session_rejoined",
				entityType: "Group",
				entityId: f.groupId,
				metadata: { sessionId: f.sessionId },
			},
			tx,
		);
	});
}

type MeetingGroup = {
	id: string;
	name: string;
	meetsEvery: "weekly" | "biweekly" | "monthly" | null;
	meetsDay: number | null;
	meetsStart: string | null;
	meetsEnd: string | null;
	location: string | null;
	askRsvp: boolean;
	allowGuests: boolean;
	reminderDaysBefore: number | null;
};

const MEETING_GROUP_SELECT = {
	id: true,
	name: true,
	meetsEvery: true,
	meetsDay: true,
	meetsStart: true,
	meetsEnd: true,
	location: true,
	askRsvp: true,
	allowGuests: true,
	reminderDaysBefore: true,
} as const;

/** Makes the session's future meetings for one group; skips ones already there. */
async function makeMeetings(
	g: MeetingGroup,
	session: SessionRow,
	userId: string,
	timezone: string,
	now: Date,
): Promise<number | null> {
	if (!g.meetsEvery || g.meetsDay === null || !g.meetsStart) return null;
	const end = g.meetsEnd ?? g.meetsStart;
	const days = sessionMeetingDays(
		{ every: g.meetsEvery, day: g.meetsDay },
		session,
		meetingDates,
	);
	const slots = days
		.map((d) => ({
			startsAt: fromCampusLocal(`${d}T${g.meetsStart}`, timezone),
			endsAt: fromCampusLocal(`${d}T${end}`, timezone),
		}))
		.filter((s) => s.startsAt > now);
	if (slots.length === 0) return 0;
	const existing = new Set(
		(
			await db.groupEvent.findMany({
				where: {
					groupId: g.id,
					deletedAt: null,
					startsAt: { in: slots.map((s) => s.startsAt) },
				},
				select: { startsAt: true },
			})
		).map((e) => e.startsAt.getTime()),
	);
	const fresh = slots.filter((s) => !existing.has(s.startsAt.getTime()));
	if (fresh.length === 0) return 0;
	await db.$transaction(async (tx) => {
		await tx.groupEvent.createMany({
			data: fresh.map((s) => ({
				groupId: g.id,
				sessionId: session.id,
				name: g.name,
				...s,
				location: g.location,
				askRsvp: g.askRsvp,
				allowGuests: g.askRsvp && g.allowGuests,
				reminderDaysBefore: g.reminderDaysBefore,
				createdByUserId: userId,
			})),
		});
		await audit(
			{
				actorUserId: userId,
				action: "group.events_added",
				entityType: "Group",
				entityId: g.id,
				metadata: { count: fresh.length, sessionId: session.id },
			},
			tx,
		);
	});
	return fresh.length;
}

export async function _addSessionMeetings(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ added: number }> {
	const f = z.object({ groupId: id, sessionId: id }).parse(input);
	const loaded = await loadGroupResource(f.groupId);
	if (!loaded) throw new NotFoundError("Group", f.groupId);
	requirePermission(user, "group.lead", loaded.resource);
	const session = await requireSession(f.sessionId);
	const g = await db.group.findUniqueOrThrow({
		where: { id: f.groupId },
		select: MEETING_GROUP_SELECT,
	});
	const { timezone } = await getChurchPlace();
	const added = await makeMeetings(g, session, user.id, timezone, now);
	if (added === null) {
		throw new ValidationError(
			"Set the meeting schedule (how often, day and start time) in Settings first.",
		);
	}
	return { added };
}

/** Every following group (not on a break) gets the session's meetings. */
export async function _addSessionMeetingsForAll(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ added: number; groups: number; noSchedule: string[] }> {
	const { sessionId } = z.object({ sessionId: id }).parse(input);
	requirePermission(user, "group.edit");
	const session = await requireSession(sessionId);
	const groups = await db.group.findMany({
		where: {
			deletedAt: null,
			everyone: false,
			groupType: { usesSessions: true },
			sessionSkips: { none: { sessionId } },
		},
		orderBy: { name: "asc" },
		select: MEETING_GROUP_SELECT,
	});
	const { timezone } = await getChurchPlace();
	let added = 0;
	let touched = 0;
	const noSchedule: string[] = [];
	for (const g of groups) {
		const n = await makeMeetings(g, session, user.id, timezone, now);
		if (n === null) noSchedule.push(g.name);
		else if (n > 0) {
			added += n;
			touched++;
		}
	}
	return { added, groups: touched, noSchedule };
}
