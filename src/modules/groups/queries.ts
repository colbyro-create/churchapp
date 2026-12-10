// Group reads (docs/07 § 37).
// - Leader app: group.view lists every group; a group's own leaders (and
//   group.edit) see its full roster through group.lead.
// - Members app: anyone signed in sees listed groups; active members see
//   the roster with contact info (group.roster). Children (18 and under) in
//   a roster are shown only to admins/staff and their own family.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import {
	can,
	type GroupResource,
	requirePermission,
} from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { displayName } from "@/modules/people/display";
import { familyFor } from "@/modules/registrations/family";
import { visibleRoster } from "./rules";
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
			imageKey: true,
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

export type GroupCard = {
	id: string;
	name: string;
	typeId: string | null;
	typeName: string | null;
	description: string | null;
	schedule: string | null;
	location: string | null;
	imageKey: string | null;
	joinMode: JoinMode;
	isListed: boolean;
	memberCount: number;
	pendingCount: number;
	leaders: string[];
};

const cardSelect = {
	id: true,
	name: true,
	description: true,
	schedule: true,
	location: true,
	imageKey: true,
	joinMode: true,
	isListed: true,
	groupType: { select: { id: true, name: true } },
	members: {
		where: { person: { deletedAt: null } },
		select: {
			status: true,
			role: true,
			person: { select: { firstName: true, nickname: true, lastName: true } },
		},
	},
} as const;

type CardRow = {
	id: string;
	name: string;
	description: string | null;
	schedule: string | null;
	location: string | null;
	imageKey: string | null;
	joinMode: JoinMode;
	isListed: boolean;
	groupType: { id: string; name: string } | null;
	members: {
		status: "active" | "pending";
		role: "leader" | "member";
		person: { firstName: string; nickname: string | null; lastName: string };
	}[];
};

function toCard(g: CardRow): GroupCard {
	const active = g.members.filter((m) => m.status === "active");
	return {
		id: g.id,
		name: g.name,
		typeId: g.groupType?.id ?? null,
		typeName: g.groupType?.name ?? null,
		description: g.description,
		schedule: g.schedule,
		location: g.location,
		imageKey: g.imageKey,
		joinMode: g.joinMode,
		isListed: g.isListed,
		memberCount: active.length,
		pendingCount: g.members.length - active.length,
		leaders: active
			.filter((m) => m.role === "leader")
			.map((m) => displayName(m.person)),
	};
}

// ─── Leader app ────────────────────────────────────────────────────────────

export async function listGroupsForLeaders(
	user: AppUser,
): Promise<GroupCard[]> {
	requirePermission(user, "group.view");
	const rows = await db.group.findMany({
		where: { deletedAt: null },
		orderBy: { name: "asc" },
		select: cardSelect,
	});
	return rows.map(toCard);
}

export type RosterRow = {
	memberId: string;
	personId: string;
	name: string;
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
		...toCard(row),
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

const finderSelect = {
	...cardSelect,
	members: {
		where: { person: { deletedAt: null } },
		select: {
			personId: true,
			status: true,
			role: true,
			person: { select: { firstName: true, nickname: true, lastName: true } },
		},
	},
} as const;

/** Listed groups for "Find a group", with this person's own status. */
export async function listFinderGroups(user: AppUser): Promise<FinderGroup[]> {
	const rows = await db.group.findMany({
		where: { deletedAt: null, isListed: true },
		orderBy: { name: "asc" },
		select: finderSelect,
	});
	return rows.map((g) => ({
		...toCard(g),
		myStatus: statusFor(g.members, user.personId),
	}));
}

/** Groups this person is in or has asked to join (listed or not). */
export async function listMyGroups(user: AppUser): Promise<FinderGroup[]> {
	if (!user.personId) return [];
	const rows = await db.group.findMany({
		where: {
			deletedAt: null,
			members: { some: { personId: user.personId } },
		},
		orderBy: { name: "asc" },
		select: finderSelect,
	});
	return rows.map((g) => ({
		...toCard(g),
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
	if (!row.isListed && !familyInGroup && !can(user, "group.view")) return null;

	const canLead = can(user, "group.lead", loaded.resource);
	const seesRoster = can(user, "group.roster", loaded.resource);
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

	return {
		...toCard(row),
		myStatus: statusFor(row.members, user.personId),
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
