// Group reads (docs/07 § 37).
// - Leader app: group.view lists every group; a group's own leaders (and
//   group.edit) see its full roster through group.lead.
// - Members app: anyone signed in sees listed groups; active members see
//   the roster with contact info (group.roster). Children (18 and under) in
//   a roster are shown only to admins/staff and their own family.

import "server-only";
import type { Prisma } from "@prisma/client";
import { cache } from "react";
import type { AppUser } from "@/lib/auth/get-current-user";
import {
	can,
	type GroupResource,
	requirePermission,
} from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { displayName } from "@/modules/people/display";
import { familyFor } from "@/modules/registrations/family";
import { isAdultWithRecord } from "./chat-access";
import {
	canSeeGroup,
	type Enrollment,
	enrollment,
	scheduleText,
	visibleRoster,
} from "./rules";
import type { JoinMode } from "./schema";

// ─── Shared ────────────────────────────────────────────────────────────────

export type GroupTypeRow = {
	id: string;
	name: string;
	description: string | null;
	isActive: boolean;
};

/** Active group types, in order (used by forms and the finder). */
export async function listGroupTypes(): Promise<GroupTypeRow[]> {
	return db.groupType.findMany({
		where: { isActive: true },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true, description: true, isActive: true },
	});
}

/** Every type, archived ones too (Groups → Types). */
export async function listAllGroupTypes(
	user: AppUser,
): Promise<GroupTypeRow[]> {
	requirePermission(user, "group.manage");
	return db.groupType.findMany({
		orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true, description: true, isActive: true },
	});
}

/** The group plus who leads it and who's in it (active). */
export async function loadGroupResource(groupId: string) {
	const group = await db.group.findFirst({
		where: { id: groupId, deletedAt: null },
		select: {
			id: true,
			name: true,
			joinMode: true,
			isListed: true,
			visibility: true,
			closedMessage: true,
			autoCloseOn: true,
			closeAtCount: true,
			membersConfidential: true,
			imageKey: true,
			everyone: true,
			members: {
				where: { status: "active", person: { deletedAt: null } },
				select: { personId: true, role: true },
			},
		},
	});
	if (!group) return null;
	const resource: GroupResource = {
		leaderPersonIds: group.members
			.filter((m) => m.role === "leader")
			.map((m) => m.personId),
		memberPersonIds: group.members.map((m) => m.personId),
	};
	return { group, resource };
}

export type GroupTagChip = { id: string; label: string };

export type GroupCard = {
	id: string;
	name: string;
	typeId: string | null;
	typeName: string | null;
	description: string | null;
	/** Free-text extra ("Starts Jan 12"). */
	schedule: string | null;
	/** "Meets weekly on Sundays from 7–8 PM" (pattern + extra). */
	scheduleText: string | null;
	meetsEvery: "weekly" | "biweekly" | "monthly" | null;
	meetsDay: number | null;
	meetsStart: string | null;
	meetsEnd: string | null;
	locationType: "physical" | "virtual";
	location: string | null;
	address: string | null;
	virtualUrl: string | null;
	imageKey: string | null;
	joinMode: JoinMode;
	visibility: "public" | "link" | "private";
	isListed: boolean;
	closedMessage: string | null;
	autoCloseOn: string | null;
	closeAtCount: number | null;
	alertAtCount: number | null;
	membersConfidential: boolean;
	contactEmail: string | null;
	showLeaders: boolean;
	showSchedule: boolean;
	reminderDaysBefore: number | null;
	askRsvp: boolean;
	allowGuests: boolean;
	attendanceReminder: boolean;
	/** Taking people right now (closed / past date / full taken into account). */
	enrollment: Enrollment;
	memberCount: number;
	pendingCount: number;
	leaders: string[];
	tags: GroupTagChip[];
};

const cardSelect = {
	id: true,
	name: true,
	description: true,
	schedule: true,
	meetsEvery: true,
	meetsDay: true,
	meetsStart: true,
	meetsEnd: true,
	locationType: true,
	location: true,
	address: true,
	virtualUrl: true,
	imageKey: true,
	joinMode: true,
	visibility: true,
	isListed: true,
	closedMessage: true,
	autoCloseOn: true,
	closeAtCount: true,
	alertAtCount: true,
	membersConfidential: true,
	contactEmail: true,
	showLeaders: true,
	showSchedule: true,
	reminderDaysBefore: true,
	askRsvp: true,
	allowGuests: true,
	attendanceReminder: true,
	groupType: { select: { id: true, name: true } },
	tags: {
		select: { tag: { select: { id: true, category: true, name: true } } },
	},
	members: {
		where: { person: { deletedAt: null } },
		select: {
			personId: true,
			status: true,
			role: true,
			person: { select: { firstName: true, nickname: true, lastName: true } },
		},
	},
} satisfies Prisma.GroupSelect;

type CardRow = Prisma.GroupGetPayload<{ select: typeof cardSelect }>;

export function tagLabel(t: { category: string | null; name: string }) {
	return t.category ? `${t.category}: ${t.name}` : t.name;
}

/** Today in the church's time zone, "YYYY-MM-DD". */
export async function churchTodayKey(now = new Date()): Promise<string> {
	const { timezone } = await getChurchPlace();
	return now.toLocaleDateString("en-CA", { timeZone: timezone });
}

function toCard(g: CardRow, todayKey: string): GroupCard {
	const active = g.members.filter((m) => m.status === "active");
	const autoCloseOn = g.autoCloseOn?.toISOString().slice(0, 10) ?? null;
	return {
		id: g.id,
		name: g.name,
		typeId: g.groupType?.id ?? null,
		typeName: g.groupType?.name ?? null,
		description: g.description,
		schedule: g.schedule,
		scheduleText: scheduleText(g),
		meetsEvery: g.meetsEvery,
		meetsDay: g.meetsDay,
		meetsStart: g.meetsStart,
		meetsEnd: g.meetsEnd,
		locationType: g.locationType,
		location: g.location,
		address: g.address,
		virtualUrl: g.virtualUrl,
		imageKey: g.imageKey,
		joinMode: g.joinMode,
		visibility: g.visibility,
		isListed: g.visibility === "public",
		closedMessage: g.closedMessage,
		autoCloseOn,
		closeAtCount: g.closeAtCount,
		alertAtCount: g.alertAtCount,
		membersConfidential: g.membersConfidential,
		contactEmail: g.contactEmail,
		showLeaders: g.showLeaders,
		showSchedule: g.showSchedule,
		reminderDaysBefore: g.reminderDaysBefore,
		askRsvp: g.askRsvp,
		allowGuests: g.allowGuests,
		attendanceReminder: g.attendanceReminder,
		enrollment: enrollment(
			{ joinMode: g.joinMode, autoCloseOn, closeAtCount: g.closeAtCount },
			active.length,
			todayKey,
		),
		memberCount: active.length,
		pendingCount: g.members.length - active.length,
		leaders: active
			.filter((m) => m.role === "leader")
			.map((m) => displayName(m.person)),
		tags: g.tags
			.map((t) => ({ id: t.tag.id, label: tagLabel(t.tag) }))
			.sort((a, b) => a.label.localeCompare(b.label)),
	};
}

// ─── Leader app ────────────────────────────────────────────────────────────

export async function listGroupsForLeaders(
	user: AppUser,
): Promise<GroupCard[]> {
	requirePermission(user, "group.view");
	const rows = await db.group.findMany({
		// Heart City Prayer has its own page, not a row here (docs/07 § 160).
		where: { deletedAt: null, everyone: false },
		orderBy: { name: "asc" },
		select: cardSelect,
	});
	const todayKey = await churchTodayKey();
	return rows.map((r) => toCard(r, todayKey));
}

export type RosterRow = {
	memberId: string;
	personId: string;
	name: string;
	/** First name as people use it (nickname if set). */
	firstName: string;
	lastName: string;
	photoKey: string | null;
	role: "leader" | "member";
	email: string | null;
	phone: string | null;
	isChild: boolean;
	householdId: string | null;
	joinedAt: Date | null;
	createdAt: Date;
};

export type GroupDetail = GroupCard & {
	members: RosterRow[];
	requests: RosterRow[];
	/** Children in the group this viewer may not see. */
	hiddenChildren: number;
	hiddenRequests: number;
	/** Approve requests / remove members (group.lead). */
	canLead: boolean;
	canEdit: boolean;
	canManage: boolean;
};

async function rosterRows(groupId: string, today: Date) {
	const rows = await db.groupMember.findMany({
		where: { groupId, person: { deletedAt: null } },
		orderBy: [{ role: "asc" }, { person: { lastName: "asc" } }],
		select: {
			id: true,
			role: true,
			status: true,
			joinedAt: true,
			createdAt: true,
			person: {
				select: {
					id: true,
					firstName: true,
					nickname: true,
					lastName: true,
					email: true,
					phone: true,
					birthdate: true,
					householdId: true,
					photoR2Key: true,
				},
			},
		},
	});
	return rows.map((r) => ({
		status: r.status,
		row: {
			memberId: r.id,
			personId: r.person.id,
			name: displayName(r.person),
			firstName: r.person.nickname || r.person.firstName,
			lastName: r.person.lastName,
			photoKey: r.person.photoR2Key,
			role: r.role,
			email: r.person.email,
			phone: r.person.phone,
			isChild: isProtectedMinor(r.person.birthdate, today),
			householdId: r.person.householdId,
			joinedAt: r.joinedAt,
			createdAt: r.createdAt,
		} satisfies RosterRow,
	}));
}

/** Whose children this viewer may see: their own family. */
async function viewerFamily(user: AppUser, today: Date) {
	const family = await familyFor(user.personId, today);
	return { family, ids: new Set(family.map((f) => f.id)) };
}

/**
 * Full group for the leader app (group.view) or a group's own leader
 * (group.lead). Null when it doesn't exist or this user may not see it.
 */
export async function getGroupForLeaders(
	user: AppUser,
	groupId: string,
	today = new Date(),
): Promise<GroupDetail | null> {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) return null;
	if (!can(user, "group.view") && !can(user, "group.lead", loaded.resource)) {
		return null;
	}
	const row = await db.group.findUniqueOrThrow({
		where: { id: groupId },
		select: cardSelect,
	});
	const all = await rosterRows(groupId, today);
	const { ids } = await viewerFamily(user, today);
	const viewer = {
		seesMinors: can(user, "people.read_minors"),
		familyPersonIds: ids,
	};
	const members = visibleRoster(
		all.filter((r) => r.status === "active").map((r) => r.row),
		viewer,
	);
	const requests = visibleRoster(
		all.filter((r) => r.status === "pending").map((r) => r.row),
		viewer,
	);
	return {
		...toCard(row, await churchTodayKey(today)),
		members: members.shown,
		requests: requests.shown,
		hiddenChildren: members.hiddenChildren,
		hiddenRequests: requests.hiddenChildren,
		canLead: can(user, "group.lead", loaded.resource),
		canEdit: can(user, "group.edit"),
		canManage: can(user, "group.manage"),
	};
}

// ─── Members app ───────────────────────────────────────────────────────────

export type MyGroupStatus = "leader" | "member" | "pending" | null;

export type FinderGroup = GroupCard & { myStatus: MyGroupStatus };

function statusFor(
	members: { personId: string; status: string; role: string }[],
	personId: string | null,
): MyGroupStatus {
	if (!personId) return null;
	const m = members.find((x) => x.personId === personId);
	if (!m) return null;
	if (m.status === "pending") return "pending";
	return m.role === "leader" ? "leader" : "member";
}

const finderSelect = cardSelect;

/**
 * What someone outside a group may see: no street address, online link or
 * (when the leader turned them off) leaders and schedule.
 */
function forOutsider(card: GroupCard): GroupCard {
	return {
		...card,
		address: null,
		virtualUrl: null,
		leaders: card.showLeaders ? card.leaders : [],
		scheduleText: card.showSchedule ? card.scheduleText : null,
		schedule: card.showSchedule ? card.schedule : null,
	};
}

/** What anyone (no account) sees of a group on /join/[id] (§ 55). */
export type PublicGroup = {
	id: string;
	name: string;
	typeName: string | null;
	description: string | null;
	imageKey: string | null;
	scheduleText: string | null;
	locationType: "physical" | "virtual";
	/** Place name only — never the street address or meeting link. */
	location: string | null;
	enrollment: Enrollment;
	closedMessage: string | null;
};

/** Public and link-only groups (not the church-wide prayer group). */
export async function getPublicGroup(
	groupId: string,
	today = new Date(),
): Promise<PublicGroup | null> {
	const row = await db.group.findFirst({
		where: {
			id: groupId,
			deletedAt: null,
			everyone: false,
			visibility: { in: ["public", "link"] },
		},
		select: finderSelect,
	});
	if (!row) return null;
	const c = forOutsider(toCard(row, await churchTodayKey(today)));
	return {
		id: c.id,
		name: c.name,
		typeName: c.typeName,
		description: c.description,
		imageKey: c.imageKey,
		scheduleText: c.scheduleText,
		locationType: c.locationType,
		location: c.location,
		enrollment: c.enrollment,
		closedMessage: c.closedMessage,
	};
}

/** Public groups for "Find a group", with this person's own status. */
export async function listFinderGroups(
	user: AppUser,
	opts: { tagId?: string } = {},
): Promise<FinderGroup[]> {
	const rows = await db.group.findMany({
		where: {
			deletedAt: null,
			visibility: "public",
			...(opts.tagId ? { tags: { some: { tagId: opts.tagId } } } : {}),
		},
		orderBy: { name: "asc" },
		select: finderSelect,
	});
	const todayKey = await churchTodayKey();
	return rows.map((g) => {
		const myStatus = statusFor(g.members, user.personId);
		const card = toCard(g, todayKey);
		return { ...(myStatus ? card : forOutsider(card)), myStatus };
	});
}

/** Tags used by at least one public group (finder filter chips). */
export async function listFinderTags(): Promise<GroupTagChip[]> {
	const tags = await db.groupTag.findMany({
		where: {
			links: { some: { group: { deletedAt: null, visibility: "public" } } },
		},
		orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, category: true, name: true },
	});
	return tags.map((t) => ({ id: t.id, label: tagLabel(t) }));
}

export type GroupTagRow = {
	id: string;
	category: string | null;
	name: string;
	groupCount: number;
};

/** Every tag, for Groups → Tags and the Settings picker. */
export async function listGroupTags(user: AppUser): Promise<GroupTagRow[]> {
	requirePermission(user, "group.view");
	const tags = await db.groupTag.findMany({
		orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			category: true,
			name: true,
			_count: { select: { links: { where: { group: { deletedAt: null } } } } },
		},
	});
	return tags.map((t) => ({
		id: t.id,
		category: t.category,
		name: t.name,
		groupCount: t._count.links,
	}));
}

/** Groups this person is in or has asked to join (listed or not). */
export async function listMyGroups(user: AppUser): Promise<FinderGroup[]> {
	if (!user.personId) return [];
	const rows = await db.group.findMany({
		where: {
			deletedAt: null,
			// The church-wide prayer group has its own card (docs/07 § 50).
			everyone: false,
			members: { some: { personId: user.personId } },
		},
		orderBy: { name: "asc" },
		select: finderSelect,
	});
	const todayKey = await churchTodayKey();
	return rows.map((g) => ({
		...toCard(g, todayKey),
		myStatus: statusFor(g.members, user.personId),
	}));
}

export type FamilyJoinState = {
	personId: string;
	name: string;
	isSelf: boolean;
	isChild: boolean;
	status: MyGroupStatus;
};

export type MemberGroupView = GroupCard & {
	myStatus: MyGroupStatus;
	/** Me + family (where I'm a grown-up) and where each stands. */
	family: FamilyJoinState[];
	/** Shown only to active members (and leaders/staff). */
	roster: RosterRow[] | null;
	/** The leader made the member list private (you're in, but can't see it). */
	rosterConfidential: boolean;
	hiddenChildren: number;
	/** This person runs this group (approve requests, edit details). */
	canLead: boolean;
	requests: RosterRow[];
	hiddenRequests: number;
};

/**
 * One group in the members app. Hidden groups are only visible to people
 * in them (or asking to be), their families, and leader-app group viewers.
 */
export async function getGroupForMember(
	user: AppUser,
	groupId: string,
	today = new Date(),
): Promise<MemberGroupView | null> {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) return null;
	const row = await db.group.findUniqueOrThrow({
		where: { id: groupId },
		select: finderSelect,
	});
	const { family, ids } = await viewerFamily(user, today);
	const familyInGroup = row.members.some((m) => ids.has(m.personId));
	if (loaded.group.everyone) {
		// The church-wide prayer group (docs/07 § 84): adults (and accounts
		// with no record yet, who join by typing their name) see its page so
		// they can join; children never do. Staff always may.
		if (
			!can(user, "group.view") &&
			user.personId &&
			!(await isAdultWithRecord(user.personId, today))
		) {
			return null;
		}
	} else if (
		!canSeeGroup(row.visibility, {
			familyInGroup,
			leaderViewer: can(user, "group.view"),
		})
	) {
		return null;
	}

	const canLead = can(user, "group.lead", loaded.resource);
	const inRoster = can(user, "group.roster", loaded.resource);
	// Confidential: only the group's leaders and staff see the list.
	const rosterConfidential =
		row.membersConfidential && inRoster && !canLead && !can(user, "group.view");
	const seesRoster = inRoster && !rosterConfidential;
	const viewer = {
		seesMinors: can(user, "people.read_minors"),
		familyPersonIds: ids,
	};
	const all = seesRoster || canLead ? await rosterRows(groupId, today) : [];
	const roster = seesRoster
		? visibleRoster(
				all.filter((r) => r.status === "active").map((r) => r.row),
				viewer,
			)
		: null;
	const requests = canLead
		? visibleRoster(
				all.filter((r) => r.status === "pending").map((r) => r.row),
				viewer,
			)
		: { shown: [], hiddenChildren: 0 };

	const myStatus = statusFor(row.members, user.personId);
	const card = toCard(row, await churchTodayKey(today));
	const insider =
		row.members.some((m) => m.status === "active" && ids.has(m.personId)) ||
		inRoster ||
		canLead ||
		can(user, "group.view");
	return {
		...(insider ? card : forOutsider(card)),
		myStatus,
		rosterConfidential,
		family: family.map((f) => ({
			personId: f.id,
			name: f.name,
			isSelf: f.isSelf,
			isChild: f.isChild,
			status: statusFor(row.members, f.id),
		})),
		roster: roster?.shown ?? null,
		hiddenChildren: roster?.hiddenChildren ?? 0,
		canLead,
		requests: requests.shown,
		hiddenRequests: requests.hiddenChildren,
	};
}

/** People a leader can add (search by name). Children only with read_minors. */
export async function searchPeopleForGroup(
	user: AppUser,
	q: string,
	today = new Date(),
): Promise<{ id: string; name: string }[]> {
	requirePermission(user, "group.edit");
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
		.filter((p) => seeMinors || !isProtectedMinor(p.birthdate, today))
		.map((p) => ({ id: p.id, name: displayName(p) }));
}

/** Same as getGroupForLeaders, shared by a group's layout and tab page. */
export const loadLeaderGroup = cache(
	(user: AppUser, groupId: string): Promise<GroupDetail | null> =>
		getGroupForLeaders(user, groupId),
);

export type GroupOverview = {
	members: number;
	leaders: number;
	asking: number;
	/** Null when this viewer may not see children. */
	children: number | null;
	joined30: number;
	joined90: number;
	left90: number;
	/** Newest members first (children only when the viewer may see them). */
	recent: { name: string; joinedAt: Date }[];
};

/** Group → Overview (leader app): simple counts, no names of who left. */
export async function getGroupOverview(
	user: AppUser,
	groupId: string,
	now = new Date(),
): Promise<GroupOverview | null> {
	const g = await loadLeaderGroup(user, groupId);
	if (!g) return null;
	const day = 24 * 3600 * 1000;
	const since30 = new Date(now.getTime() - 30 * day);
	const since90 = new Date(now.getTime() - 90 * day);
	const [rows, left90] = await Promise.all([
		db.groupMember.findMany({
			where: { groupId, status: "active", person: { deletedAt: null } },
			select: {
				joinedAt: true,
				createdAt: true,
				person: { select: { birthdate: true } },
			},
		}),
		db.auditLog.count({
			where: {
				entityType: "Group",
				entityId: groupId,
				action: { in: ["group.left", "group.member_removed"] },
				createdAt: { gte: since90 },
			},
		}),
	]);
	const joined = (r: (typeof rows)[number]) => r.joinedAt ?? r.createdAt;
	const children = rows.filter((r) =>
		isProtectedMinor(r.person.birthdate, now),
	).length;
	return {
		members: rows.length,
		leaders: g.members.filter((m) => m.role === "leader").length,
		asking: g.pendingCount,
		children: can(user, "people.read_minors") ? children : null,
		joined30: rows.filter((r) => joined(r) >= since30).length,
		joined90: rows.filter((r) => joined(r) >= since90).length,
		left90,
		recent: [...g.members]
			.sort(
				(a, b) =>
					(b.joinedAt ?? b.createdAt).getTime() -
					(a.joinedAt ?? a.createdAt).getTime(),
			)
			.slice(0, 5)
			.map((m) => ({ name: m.name, joinedAt: m.joinedAt ?? m.createdAt })),
	};
}

// ─── Automations (docs/07 § 44) ────────────────────────────────────────────

export type GroupAutomations = {
	welcomeOn: boolean;
	welcomeMessage: string | null;
	notifyLeadersOfRequests: boolean;
	joinTagId: string | null;
	joinTagName: string | null;
	/** Tag on join is staff-only (group.edit + tags.apply). */
	canSetTag: boolean;
};

/** For the group's own leaders and staff (group.lead); null otherwise. */
export async function getGroupAutomations(
	user: AppUser,
	groupId: string,
): Promise<GroupAutomations | null> {
	const loaded = await loadGroupResource(groupId);
	if (!loaded || !can(user, "group.lead", loaded.resource)) return null;
	const g = await db.group.findUniqueOrThrow({
		where: { id: groupId },
		select: {
			welcomeOn: true,
			welcomeMessage: true,
			notifyLeadersOfRequests: true,
			joinTagId: true,
			joinTag: { select: { name: true } },
		},
	});
	return {
		welcomeOn: g.welcomeOn,
		welcomeMessage: g.welcomeMessage,
		notifyLeadersOfRequests: g.notifyLeadersOfRequests,
		joinTagId: g.joinTagId,
		joinTagName: g.joinTag?.name ?? null,
		canSetTag: can(user, "group.edit") && can(user, "tags.apply"),
	};
}
