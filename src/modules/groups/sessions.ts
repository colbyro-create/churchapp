// Group sessions (docs/07 § 141): church-wide terms (Winter Groups, …).
// Each group ticks the sessions it meets in. Members sign up for each one:
// before a session starts they're asked "Keep your spot?" (one tap), and
// when it starts, members who didn't keep it move to Past members. The
// group itself carries on, so its resources, chat and history are kept.
// Joining stays open the whole session.
//
// - group.manage: add / change / delete sessions.
// - group.lead (that group's leader, or group.edit): which sessions the
//   group meets in, reminders, invite past members back, add the session's
//   meetings.
// - group.edit: add meetings for every group in a session at once.
// - group.join (yourself + your children, active members): keep a spot.
// - Session names and dates are church calendar info (no people), read
//   without a permission check (like getChurchPlace).

import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import { familyFor } from "@/modules/registrations/family";
import {
	grownUpsOf,
	liveUserIds,
	nameSelect,
	type PersonRow,
	releaseJoinTag,
} from "./automations";
import { churchTodayKey, loadGroupResource } from "./queries";
import {
	dropSessionMarkers,
	placeSessionMeetings,
	refreshSessionMarkers,
} from "./session-calendar";
import {
	inInviteWindow,
	reminderDue,
	rolloverMoves,
	type SessionDates,
	type SessionMessageKind,
	SUGGESTED_2027,
	sessionDatesProblem,
	sessionMeetingDays,
	sessionMessage,
	sessionStatus,
	sessionsAround,
	sessionsOverlap,
	sessionWeeks,
	weekOfSession,
} from "./session-rules";

export type SessionRow = SessionDates & { id: string; name: string };

const id = z.string().min(1).max(64);
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");

export const saveSessionSchema = z.object({
	id: z
		.union([id, z.literal("")])
		.optional()
		.transform((v) => v || null),
	name: z.string().trim().min(1, "Give the session a name.").max(80),
	startsOn: dateKey,
	endsOn: dateKey,
	signupsOpenOn: z
		.union([dateKey, z.literal("")])
		.optional()
		.transform((v) => v || null),
});

const key = (d: Date) => d.toISOString().slice(0, 10);
const asDate = (k: string) => new Date(`${k}T00:00:00.000Z`);

const SESSION_SELECT = {
	id: true,
	name: true,
	startsOn: true,
	endsOn: true,
	signupsOpenOn: true,
} as const;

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

/** For each group, the sessions it meets in (ids). */
export async function groupSessionMap(
	groupIds: string[],
): Promise<Map<string, Set<string>>> {
	const out = new Map<string, Set<string>>();
	if (groupIds.length === 0) return out;
	const rows = await db.groupSessionGroup.findMany({
		where: { groupId: { in: groupIds }, session: { deletedAt: null } },
		select: { groupId: true, sessionId: true },
	});
	for (const r of rows) {
		const set = out.get(r.groupId) ?? new Set<string>();
		set.add(r.sessionId);
		out.set(r.groupId, set);
	}
	return out;
}

// ─── Leader: the Sessions page ─────────────────────────────────────────────

export type SessionAdminRow = SessionRow & {
	weeks: number;
	status: "later" | "signups" | "running" | "done";
	groupCount: number;
	keptCount: number;
	meetingCount: number;
	calendar: { id: string; name: string; color: string } | null;
	showMeetings: boolean;
	meetingsOnCalendar: number;
};

export async function listSessionsForLeaders(
	user: AppUser,
	now = new Date(),
): Promise<{ sessions: SessionAdminRow[]; today: string }> {
	requirePermission(user, "group.view");
	const [rows, today] = await Promise.all([
		db.groupSession.findMany({
			where: { deletedAt: null },
			orderBy: { startsOn: "asc" },
			select: {
				...SESSION_SELECT,
				showMeetings: true,
				calendar: { select: { id: true, name: true, color: true } },
				_count: {
					select: {
						groups: { where: { group: { deletedAt: null } } },
						spots: true,
						events: { where: { deletedAt: null, canceledAt: null } },
					},
				},
			},
		}),
		churchTodayKey(now),
	]);
	const counts = await db.groupEvent.groupBy({
		by: ["sessionId"],
		where: {
			sessionId: { in: rows.filter((r) => r.calendar).map((r) => r.id) },
			deletedAt: null,
			calendarEvent: { deletedAt: null },
		},
		_count: { _all: true },
	});
	const onCal = new Map(
		counts.map((c) => [c.sessionId ?? "", c._count._all] as const),
	);
	return {
		today,
		sessions: rows.map((r) => {
			const row = toRow(r);
			return {
				...row,
				weeks: sessionWeeks(row),
				status: sessionStatus(row, today),
				groupCount: r._count.groups,
				keptCount: r._count.spots,
				meetingCount: r._count.events,
				calendar: r.calendar,
				showMeetings: r.showMeetings,
				meetingsOnCalendar: onCal.get(r.id) ?? 0,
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
			[],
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
	if (problem) throw new ValidationError(problem, []);
	await assertNoOverlap(f, f.id);
	const data = {
		name: f.name,
		startsOn: asDate(f.startsOn),
		endsOn: asDate(f.endsOn),
		signupsOpenOn: f.signupsOpenOn ? asDate(f.signupsOpenOn) : null,
	};
	const saved = await db.$transaction(async (tx) => {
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
	if (f.id) await refreshSessionMarkers(user, f.id);
	return saved;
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
		await dropSessionMarkers(tx, sessionId);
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

// ─── One group (leaders) ───────────────────────────────────────────────────

async function requireLead(user: AppUser, groupId: string) {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) throw new NotFoundError("Group", groupId);
	requirePermission(user, "group.lead", loaded.resource);
	return loaded;
}

async function requireSession(sessionId: string): Promise<SessionRow> {
	const s = await db.groupSession.findFirst({
		where: { id: sessionId, deletedAt: null },
		select: SESSION_SELECT,
	});
	if (!s) throw new NotFoundError("GroupSession", sessionId);
	return toRow(s);
}

/** Which sessions this group meets in (replaces the list). */
export async function _setGroupSessions(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = z
		.object({ groupId: id, sessionIds: z.array(id).max(50) })
		.parse(input);
	// Which sessions a group meets in is the church's call (docs/07 § 145).
	requirePermission(user, "group.edit");
	const { group } = await requireLead(user, f.groupId);
	if (group.everyone) {
		throw new ValidationError(
			"The church prayer group doesn't use sessions.",
			[],
		);
	}
	const live = new Set((await listSessionRows()).map((s) => s.id));
	const wanted = [...new Set(f.sessionIds)].filter((s) => live.has(s));
	await db.$transaction(async (tx) => {
		await tx.groupSessionGroup.deleteMany({
			where: { groupId: f.groupId, sessionId: { notIn: wanted } },
		});
		await tx.groupSessionGroup.createMany({
			data: wanted.map((sessionId) => ({ groupId: f.groupId, sessionId })),
			skipDuplicates: true,
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.sessions_set",
				entityType: "Group",
				entityId: f.groupId,
				metadata: { sessionIds: wanted },
			},
			tx,
		);
	});
}

export type SessionGroupPick = {
	id: string;
	name: string;
	typeName: string;
	members: number;
	meets: boolean;
};

/** Every group (not the prayer group), for ticking a whole session at once. */
export async function getSessionGroupPicker(
	user: AppUser,
	sessionId: string,
): Promise<{ session: SessionRow; groups: SessionGroupPick[] }> {
	requirePermission(user, "group.edit");
	const session = await requireSession(id.parse(sessionId));
	const rows = await db.group.findMany({
		where: { deletedAt: null, everyone: false },
		select: {
			id: true,
			name: true,
			groupType: { select: { name: true, sortOrder: true } },
			sessions: { where: { sessionId: session.id }, select: { groupId: true } },
			_count: { select: { members: { where: { status: "active" } } } },
		},
	});
	const groups = rows
		.map((g) => ({
			id: g.id,
			name: g.name,
			typeName: g.groupType?.name ?? "Other groups",
			sort: g.groupType ? g.groupType.sortOrder : 9999,
			members: g._count.members,
			meets: g.sessions.length > 0,
		}))
		.sort(
			(a, b) =>
				a.sort - b.sort ||
				a.typeName.localeCompare(b.typeName) ||
				a.name.localeCompare(b.name),
		)
		.map(({ sort: _s, ...g }) => g);
	return { session, groups };
}

/** Which groups meet in this session (replaces the list for the session). */
export async function _setSessionGroups(
	user: AppUser,
	input: unknown,
): Promise<{ added: number; removed: number }> {
	requirePermission(user, "group.edit");
	const f = z
		.object({ sessionId: id, groupIds: z.array(id).max(2000) })
		.parse(input);
	const session = await requireSession(f.sessionId);
	const valid = await db.group.findMany({
		where: { id: { in: f.groupIds }, deletedAt: null, everyone: false },
		select: { id: true },
	});
	const wanted = valid.map((g) => g.id);
	return db.$transaction(async (tx) => {
		const before = await tx.groupSessionGroup.findMany({
			where: { sessionId: session.id },
			select: { groupId: true },
		});
		const had = new Set(before.map((r) => r.groupId));
		const removed = await tx.groupSessionGroup.deleteMany({
			where: { sessionId: session.id, groupId: { notIn: wanted } },
		});
		const fresh = wanted.filter((g) => !had.has(g));
		await tx.groupSessionGroup.createMany({
			data: fresh.map((groupId) => ({ groupId, sessionId: session.id })),
			skipDuplicates: true,
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.session_groups_set",
				entityType: "GroupSession",
				entityId: session.id,
				metadata: { added: fresh.length, removed: removed.count },
			},
			tx,
		);
		return { added: fresh.length, removed: removed.count };
	});
}

/** For new groups: tick sessions right after the group is made. */
export async function setSessionsForNewGroup(
	user: AppUser,
	groupId: string,
	sessionIds: string[],
): Promise<void> {
	if (sessionIds.length === 0) return;
	await _setGroupSessions(user, { groupId, sessionIds });
}

export type GroupSessionPanel = {
	isPrayerGroup: boolean;
	hasSchedule: boolean;
	today: string;
	sessions: (SessionRow & {
		weeks: number;
		week: number | null;
		status: "later" | "signups" | "running" | "done";
		meets: boolean;
		meetingCount: number;
		invitedAt: string | null;
		remindedAt: string | null;
		pastInvitedAt: string | null;
	})[];
	/** The next session this group meets in, while people are being asked. */
	signup: {
		sessionId: string;
		sessionName: string;
		kept: number;
		waiting: number;
		/** Adults who haven't answered (children are counted, never named). */
		waitingNames: string[];
		waitingChildren: number;
	} | null;
	past: { names: string[]; children: number; total: number };
};

/** The group's Sessions card (leader app Settings). */
export async function getGroupSessionPanel(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<GroupSessionPanel> {
	const { group } = await requireLead(user, groupId);
	const [g, rows, today] = await Promise.all([
		db.group.findUniqueOrThrow({
			where: { id: groupId },
			select: {
				meetsEvery: true,
				meetsDay: true,
				meetsStart: true,
				sessions: true,
				events: {
					where: {
						deletedAt: null,
						canceledAt: null,
						sessionId: { not: null },
					},
					select: { sessionId: true },
				},
				pastMembers: {
					where: { person: { deletedAt: null } },
					select: { person: { select: nameSelect } },
					orderBy: { leftAt: "desc" },
				},
			},
		}),
		listSessionRows(),
		churchTodayKey(now),
	]);
	const links = new Map(g.sessions.map((s) => [s.sessionId, s]));
	const counts = new Map<string, number>();
	for (const e of g.events) {
		if (e.sessionId)
			counts.set(e.sessionId, (counts.get(e.sessionId) ?? 0) + 1);
	}
	const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
	const sessions = rows
		.filter((s) => s.endsOn >= today)
		.map((s) => {
			const l = links.get(s.id);
			return {
				...s,
				weeks: sessionWeeks(s),
				week: weekOfSession(s, today),
				status: sessionStatus(s, today),
				meets: Boolean(l),
				meetingCount: counts.get(s.id) ?? 0,
				invitedAt: iso(l?.invitedAt),
				remindedAt: iso(l?.remindedAt),
				pastInvitedAt: iso(l?.pastInvitedAt),
			};
		});
	const asking = sessions.find((s) => s.meets && s.status === "signups");
	let signup: GroupSessionPanel["signup"] = null;
	if (asking) {
		const { kept, waiting } = await spotState(groupId, asking.id);
		const waitingAdults = waiting.filter(
			(p) => !isProtectedMinor(p.birthdate, now),
		);
		signup = {
			sessionId: asking.id,
			sessionName: asking.name,
			kept: kept.length,
			waiting: waiting.length,
			waitingNames: waitingAdults.map(nameOf),
			waitingChildren: waiting.length - waitingAdults.length,
		};
	}
	const pastPeople = g.pastMembers.map((p) => p.person);
	const pastAdults = pastPeople.filter(
		(p) => !isProtectedMinor(p.birthdate, now),
	);
	return {
		isPrayerGroup: group.everyone,
		hasSchedule: Boolean(g.meetsEvery && g.meetsDay !== null && g.meetsStart),
		today,
		sessions,
		signup,
		past: {
			names: pastAdults.map(nameOf),
			children: pastPeople.length - pastAdults.length,
			total: pastPeople.length,
		},
	};
}

const nameOf = (p: Pick<PersonRow, "firstName" | "nickname" | "lastName">) =>
	`${p.nickname || p.firstName} ${p.lastName}`.trim();

/** Active members (not leaders) who have / haven't kept a spot. */
async function spotState(groupId: string, sessionId: string) {
	const [members, spots] = await Promise.all([
		db.groupMember.findMany({
			where: {
				groupId,
				status: "active",
				role: "member",
				person: { deletedAt: null },
			},
			select: { joinedAt: true, person: { select: nameSelect } },
		}),
		db.groupSessionSpot.findMany({
			where: { groupId, sessionId },
			select: { personId: true },
		}),
	]);
	const keptIds = new Set(spots.map((s) => s.personId));
	const kept = members
		.filter((m) => keptIds.has(m.person.id))
		.map((m) => m.person);
	const waiting = members
		.filter((m) => !keptIds.has(m.person.id))
		.map((m) => m.person);
	return { kept, waiting, keptIds, members };
}

// ─── Messages ──────────────────────────────────────────────────────────────

type Recipient = {
	person: PersonRow;
	childNames: string[];
	includesSelf: boolean;
};

/** One message per grown-up: adults hear for themselves, parents for their children. */
async function recipientsFor(
	people: PersonRow[],
	now: Date,
): Promise<Recipient[]> {
	const byId = new Map<string, Recipient>();
	for (const p of people) {
		const child = isProtectedMinor(p.birthdate, now);
		const to = child ? await grownUpsOf(p.householdId, now) : [p];
		for (const t of to) {
			const r = byId.get(t.id) ?? {
				person: t,
				childNames: [],
				includesSelf: false,
			};
			if (child) r.childNames.push(p.nickname || p.firstName);
			else r.includesSelf = true;
			byId.set(t.id, r);
		}
	}
	return [...byId.values()];
}

async function sendSessionMessages(
	kind: SessionMessageKind,
	group: { id: string; name: string },
	session: SessionRow,
	people: PersonRow[],
	origin: string,
	sender: PushSender | null | undefined,
	now: Date,
): Promise<{ pushedUserIds: string[]; emails: string[] }> {
	const out = { pushedUserIds: [] as string[], emails: [] as string[] };
	const url = `${origin}/my/groups/${group.id}`;
	for (const r of await recipientsFor(people, now)) {
		const m = sessionMessage({
			kind,
			groupName: group.name,
			sessionName: session.name,
			startsOn: session.startsOn,
			childNames: r.childNames,
			includesSelf: r.includesSelf,
			url,
		});
		const userIds = await liveUserIds([r.person]);
		const payload = {
			title: m.title,
			body: m.body,
			url: `/my/groups/${group.id}`,
			tag: `group-session-${group.id}-${session.id}`,
		};
		if (sender === undefined) await sendPushToUsers(userIds, payload);
		else await sendPushToUsers(userIds, payload, sender);
		out.pushedUserIds.push(...userIds);
		if (r.person.email) {
			out.emails.push(r.person.email);
			if (emailEnabled())
				await sendEmail({
					to: r.person.email,
					subject: m.subject,
					text: m.text,
				});
		}
	}
	return out;
}

/** "Keep your spot?" (or a reminder) to members who haven't answered. */
export async function sendSessionInvites(
	groupId: string,
	sessionId: string,
	kind: "invite" | "reminder",
	origin: string,
	sender?: PushSender | null,
	now = new Date(),
) {
	const [group, session] = await Promise.all([
		db.group.findFirst({
			where: { id: groupId, deletedAt: null },
			select: { id: true, name: true },
		}),
		requireSession(sessionId),
	]);
	if (!group) return { pushedUserIds: [], emails: [], people: 0 };
	const { waiting } = await spotState(groupId, sessionId);
	const sent = await sendSessionMessages(
		kind,
		group,
		session,
		waiting,
		origin,
		sender,
		now,
	);
	await db.groupSessionGroup.update({
		where: { groupId_sessionId: { groupId, sessionId } },
		data:
			kind === "invite"
				? { invitedAt: now }
				: { remindedAt: now, invitedAt: undefined },
	});
	// An invite sent by a reminder button counts as the invite too.
	if (kind === "reminder") {
		await db.groupSessionGroup.updateMany({
			where: { groupId, sessionId, invitedAt: null },
			data: { invitedAt: now },
		});
	}
	return { ...sent, people: waiting.length };
}

/** Leader button: send the ask now, or a reminder (once a day). */
export async function _remindSessionSpots(
	user: AppUser,
	input: unknown,
	origin: string,
	now = new Date(),
): Promise<{ people: number }> {
	const f = z.object({ groupId: id, sessionId: id }).parse(input);
	await requireLead(user, f.groupId);
	const session = await requireSession(f.sessionId);
	const today = await churchTodayKey(now);
	if (!inInviteWindow(session, today)) {
		throw new ValidationError(
			"You can ask people to keep their spot from when sign-ups open until the session starts.",
			[],
		);
	}
	const link = await db.groupSessionGroup.findUnique({
		where: { groupId_sessionId: f },
	});
	if (!link)
		throw new ValidationError("This group isn't meeting in that session.", []);
	const last = link.remindedAt ?? link.invitedAt;
	if (last && now.getTime() - last.getTime() < 20 * 3600_000) {
		throw new ValidationError(
			"A message already went out today. Try again tomorrow.",
			[],
		);
	}
	const r = await sendSessionInvites(
		f.groupId,
		f.sessionId,
		link.invitedAt ? "reminder" : "invite",
		origin,
		undefined,
		now,
	);
	await audit({
		actorUserId: user.id,
		action: "group.session_reminded",
		entityType: "Group",
		entityId: f.groupId,
		metadata: { sessionId: f.sessionId, people: r.people },
	});
	return { people: r.people };
}

/** Leader button: tell past members the group is meeting again (once a session). */
export async function _invitePastMembersBack(
	user: AppUser,
	input: unknown,
	origin: string,
	sender?: PushSender | null,
	now = new Date(),
): Promise<{ people: number; sent: number }> {
	const { groupId } = z.object({ groupId: id }).parse(input);
	const { group } = await requireLead(user, groupId);
	const today = await churchTodayKey(now);
	const links = await db.groupSessionGroup.findMany({
		where: { groupId, session: { deletedAt: null } },
		select: {
			sessionId: true,
			pastInvitedAt: true,
			session: { select: SESSION_SELECT },
		},
	});
	const target = links
		.map((l) => ({ ...l, s: toRow(l.session) }))
		.filter((l) => l.s.endsOn >= today)
		.sort((a, b) => a.s.startsOn.localeCompare(b.s.startsOn))[0];
	if (!target) {
		throw new ValidationError(
			"Tick a session this group meets in first (Settings → Sessions).",
			[],
		);
	}
	if (target.pastInvitedAt) {
		throw new ValidationError(
			`Past members were already invited back for ${target.s.name}.`,
			[],
		);
	}
	const past = await db.groupPastMember.findMany({
		where: { groupId, person: { deletedAt: null } },
		select: { person: { select: nameSelect } },
	});
	const sent = await sendSessionMessages(
		"past",
		{ id: groupId, name: group.name },
		target.s,
		past.map((p) => p.person),
		origin,
		sender,
		now,
	);
	await db.groupSessionGroup.update({
		where: { groupId_sessionId: { groupId, sessionId: target.sessionId } },
		data: { pastInvitedAt: now },
	});
	await audit({
		actorUserId: user.id,
		action: "group.past_invited",
		entityType: "Group",
		entityId: groupId,
		metadata: { sessionId: target.sessionId, people: past.length },
	});
	return { people: past.length, sent: sent.pushedUserIds.length };
}

// ─── Members: keep my spot ─────────────────────────────────────────────────

export type MySessionPrompt = {
	groupId: string;
	groupName: string;
	session: SessionRow;
	people: { id: string; name: string; kept: boolean; isMe: boolean }[];
};

/**
 * The "keep your spot" ask for this viewer's family in each group (only
 * while the next session's sign-ups are open and they're still members).
 */
export async function getMySessionPrompts(
	user: AppUser,
	now = new Date(),
	groupId?: string,
): Promise<MySessionPrompt[]> {
	if (!user.personId) return [];
	const [rows, today, family] = await Promise.all([
		listSessionRows(),
		churchTodayKey(now),
		familyFor(user.personId, now),
	]);
	const open = rows.filter((s) => inInviteWindow(s, today));
	if (open.length === 0 || family.length === 0) return [];
	const familyIds = family.map((f) => f.id);
	const links = await db.groupSessionGroup.findMany({
		where: {
			sessionId: { in: open.map((s) => s.id) },
			...(groupId ? { groupId } : {}),
			group: {
				deletedAt: null,
				members: {
					some: {
						personId: { in: familyIds },
						status: "active",
						role: "member",
					},
				},
			},
		},
		select: {
			sessionId: true,
			group: {
				select: {
					id: true,
					name: true,
					members: {
						where: {
							personId: { in: familyIds },
							status: "active",
							role: "member",
						},
						select: { personId: true },
					},
				},
			},
		},
	});
	if (links.length === 0) return [];
	const spots = await db.groupSessionSpot.findMany({
		where: {
			personId: { in: familyIds },
			sessionId: { in: links.map((l) => l.sessionId) },
		},
		select: { groupId: true, sessionId: true, personId: true },
	});
	const keptKey = new Set(
		spots.map((s) => `${s.groupId}:${s.sessionId}:${s.personId}`),
	);
	const nameById = new Map(family.map((f) => [f.id, f.name]));
	const sessionById = new Map(open.map((s) => [s.id, s]));
	return links.map((l) => ({
		groupId: l.group.id,
		groupName: l.group.name,
		session: sessionById.get(l.sessionId) as SessionRow,
		people: l.group.members.map((m) => ({
			id: m.personId,
			name: nameById.get(m.personId) ?? "",
			kept: keptKey.has(`${l.group.id}:${l.sessionId}:${m.personId}`),
			isMe: m.personId === user.personId,
		})),
	}));
}

export async function _keepMySpot(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ kept: number }> {
	const f = z
		.object({
			groupId: id,
			sessionId: id,
			personIds: z.array(id).min(1).max(20),
		})
		.parse(input);
	const family = await familyFor(user.personId, now);
	requirePermission(user, "group.join", {
		personIds: f.personIds,
		familyPersonIds: family.map((p) => p.id),
	});
	const session = await requireSession(f.sessionId);
	if (!inInviteWindow(session, await churchTodayKey(now))) {
		throw new ValidationError(
			`${session.name} has started. You're still in the group if you haven't been moved; otherwise tap Join.`,
			[],
		);
	}
	const link = await db.groupSessionGroup.findUnique({
		where: {
			groupId_sessionId: { groupId: f.groupId, sessionId: f.sessionId },
		},
		select: { groupId: true },
	});
	if (!link) throw new NotFoundError("Group", f.groupId);
	const members = await db.groupMember.findMany({
		where: {
			groupId: f.groupId,
			personId: { in: f.personIds },
			status: "active",
			group: { deletedAt: null },
		},
		select: { personId: true },
	});
	if (members.length === 0) {
		throw new ValidationError("Only people in this group can keep a spot.", []);
	}
	await db.$transaction(async (tx) => {
		await tx.groupSessionSpot.createMany({
			data: members.map((m) => ({
				groupId: f.groupId,
				sessionId: f.sessionId,
				personId: m.personId,
				keptByUserId: user.id,
			})),
			skipDuplicates: true,
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.spot_kept",
				entityType: "Group",
				entityId: f.groupId,
				metadata: { sessionId: f.sessionId, count: members.length },
			},
			tx,
		);
	});
	return { kept: members.length };
}

// ─── Daily job ─────────────────────────────────────────────────────────────

/**
 * Daily: send "keep your spot" when a session's sign-ups open, a reminder a
 * week before it starts, and on its first day move members who didn't keep
 * their spot to Past members.
 */
export async function runGroupSessions(
	origin: string,
	now = new Date(),
	sender?: PushSender | null,
): Promise<{ invited: number; reminded: number; moved: number }> {
	const today = await churchTodayKey(now);
	const rows = await listSessionRows();
	const out = { invited: 0, reminded: 0, moved: 0 };
	for (const s of rows) {
		if (s.endsOn < today) continue;
		const links = await db.groupSessionGroup.findMany({
			where: { sessionId: s.id, group: { deletedAt: null, everyone: false } },
		});
		for (const l of links) {
			try {
				if (inInviteWindow(s, today)) {
					if (!l.invitedAt) {
						await sendSessionInvites(
							l.groupId,
							s.id,
							"invite",
							origin,
							sender,
							now,
						);
						out.invited++;
					} else if (!l.remindedAt && reminderDue(s, today)) {
						await sendSessionInvites(
							l.groupId,
							s.id,
							"reminder",
							origin,
							sender,
							now,
						);
						out.reminded++;
					}
				} else if (today >= s.startsOn && !l.rolledOverAt) {
					out.moved += await rollOver(l.groupId, s, l.invitedAt, now);
				}
			} catch (err) {
				console.error("[groups] session job failed", l.groupId, err);
			}
		}
	}
	return out;
}

/** Move members who didn't keep their spot to Past members. */
export async function rollOver(
	groupId: string,
	session: SessionRow,
	invitedAt: Date | null,
	now = new Date(),
): Promise<number> {
	const { members, keptIds } = await spotState(groupId, session.id);
	const moves = rolloverMoves(
		members.map((m) => ({
			personId: m.person.id,
			role: "member" as const,
			joinedAt: m.joinedAt,
		})),
		keptIds,
		invitedAt,
	);
	const owner = await db.groupSession.findUniqueOrThrow({
		where: { id: session.id },
		select: { createdByUserId: true },
	});
	const lastSession = await db.groupSession.findFirst({
		where: {
			deletedAt: null,
			endsOn: { lt: asDate(session.startsOn) },
			groups: { some: { groupId } },
		},
		orderBy: { endsOn: "desc" },
		select: { id: true },
	});
	await db.$transaction(async (tx) => {
		if (moves.length) {
			await tx.groupMember.deleteMany({
				where: { groupId, personId: { in: moves }, role: "member" },
			});
			await releaseJoinTag(tx, groupId, moves);
			for (const personId of moves) {
				await tx.groupPastMember.upsert({
					where: { groupId_personId: { groupId, personId } },
					create: { groupId, personId, lastSessionId: lastSession?.id ?? null },
					update: { leftAt: now, lastSessionId: lastSession?.id ?? null },
				});
			}
		}
		await tx.groupSessionGroup.update({
			where: { groupId_sessionId: { groupId, sessionId: session.id } },
			data: { rolledOverAt: now },
		});
		await audit(
			{
				// The daily job acts for whoever set up the session.
				actorUserId: owner.createdByUserId,
				action: "group.session_rolled_over",
				entityType: "Group",
				entityId: groupId,
				metadata: {
					sessionId: session.id,
					moved: moves.length,
					by: "daily job",
				},
			},
			tx,
		);
	});
	return moves.length;
}

/** When someone joins again, they're no longer a past member. */
export async function clearPastMembers(
	tx: Pick<typeof db, "groupPastMember">,
	groupId: string,
	personIds: string[],
): Promise<void> {
	if (personIds.length === 0) return;
	await tx.groupPastMember.deleteMany({
		where: { groupId, personId: { in: personIds } },
	});
}

// ─── Meetings for a session ────────────────────────────────────────────────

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
	const slots = sessionMeetingDays(
		{ every: g.meetsEvery, day: g.meetsDay },
		session,
	)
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
	await requireLead(user, f.groupId);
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
			[],
		);
	}
	if (added > 0) await placeSessionMeetings(session.id, user.id);
	return { added };
}

/** Every group meeting in the session gets its weekly meetings. */
export async function _addSessionMeetingsForAll(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ added: number; groups: number; noSchedule: string[] }> {
	const { sessionId } = z.object({ sessionId: id }).parse(input);
	requirePermission(user, "group.edit");
	const session = await requireSession(sessionId);
	const groups = await db.group.findMany({
		where: { deletedAt: null, sessions: { some: { sessionId } } },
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
	if (added > 0) await placeSessionMeetings(session.id, user.id);
	return { added, groups: touched, noSchedule };
}
