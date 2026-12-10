// Group writes (docs/07 § 37).
// - group.manage: create / delete groups, group types.
// - group.edit: change any group, add people, change roles, pictures.
// - group.lead (a group's own leader, or group.edit): edit how it meets,
//   approve or turn down requests, remove members.
// - group.join: join / ask to join / leave, for yourself and your children.
// Pictures are changed in the leader app only (group.edit).

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { familyFor } from "@/modules/registrations/family";
import { loadGroupResource } from "./queries";
import { joinOutcome } from "./rules";
import {
	addMemberSchema,
	decideRequestSchema,
	groupFormSchema,
	groupIdSchema,
	groupTypeSchema,
	joinGroupSchema,
	leaderGroupFormSchema,
	leaveGroupSchema,
	memberIdSchema,
	setGroupTypeActiveSchema,
	setRoleSchema,
	updateGroupSchema,
} from "./schema";

async function requireGroup(groupId: string) {
	const loaded = await loadGroupResource(groupId);
	if (!loaded) throw new NotFoundError("Group", groupId);
	return loaded;
}

async function assertTypeOk(groupTypeId: string | undefined) {
	if (!groupTypeId) return;
	const t = await db.groupType.findFirst({
		where: { id: groupTypeId, isActive: true },
		select: { id: true },
	});
	if (!t) {
		throw new ValidationError("Choose a group type from the list.", [
			{ path: ["groupTypeId"], message: "Unknown type" },
		]);
	}
}

// ─── Groups ────────────────────────────────────────────────────────────────

export async function _createGroup(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = groupFormSchema.parse(input);
	requirePermission(user, "group.manage");
	await assertTypeOk(f.groupTypeId);
	const { campusId } = await getChurchPlace();
	return db.$transaction(async (tx) => {
		const g = await tx.group.create({
			data: {
				name: f.name,
				groupTypeId: f.groupTypeId ?? null,
				description: f.description ?? null,
				schedule: f.schedule ?? null,
				location: f.location ?? null,
				joinMode: f.joinMode,
				isListed: f.isListed,
				campusId,
				createdByUserId: user.id,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.created",
				entityType: "Group",
				entityId: g.id,
				metadata: { name: f.name },
			},
			tx,
		);
		return g;
	});
}

export async function _updateGroup(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, ...f } = updateGroupSchema.parse(input);
	requirePermission(user, "group.edit");
	await requireGroup(id);
	await assertTypeOk(f.groupTypeId);
	await db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id },
			data: {
				name: f.name,
				groupTypeId: f.groupTypeId ?? null,
				description: f.description ?? null,
				schedule: f.schedule ?? null,
				location: f.location ?? null,
				joinMode: f.joinMode,
				isListed: f.isListed,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.updated",
				entityType: "Group",
				entityId: id,
			},
			tx,
		);
	});
}

/** A group's own leader, from the members app. */
export async function _updateGroupAsLeader(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, ...f } = leaderGroupFormSchema.parse(input);
	const { resource } = await requireGroup(id);
	requirePermission(user, "group.lead", resource);
	await db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id },
			data: {
				description: f.description ?? null,
				schedule: f.schedule ?? null,
				location: f.location ?? null,
				joinMode: f.joinMode,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.updated",
				entityType: "Group",
				entityId: id,
				metadata: { by: "group leader" },
			},
			tx,
		);
	});
}

export async function _deleteGroup(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { groupId } = groupIdSchema.parse(input);
	requirePermission(user, "group.manage");
	const { group } = await requireGroup(groupId);
	await db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id: groupId },
			data: { deletedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.deleted",
				entityType: "Group",
				entityId: groupId,
				metadata: { name: group.name },
			},
			tx,
		);
	});
}

// ─── Joining ───────────────────────────────────────────────────────────────

/**
 * Join, or ask to join, for yourself and/or your children. Open groups
 * take people right away; "ask to join" groups make a request a leader
 * approves; closed groups refuse. Hidden groups can't be joined this way.
 */
export async function _joinGroup(
	user: AppUser,
	input: unknown,
	today = new Date(),
): Promise<{ status: "active" | "pending"; added: number }> {
	const { groupId, personIds } = joinGroupSchema.parse(input);
	const family = await familyFor(user.personId, today);
	requirePermission(user, "group.join", {
		personIds,
		familyPersonIds: family.map((f) => f.id),
	});
	const { group } = await requireGroup(groupId);
	if (!group.isListed) throw new NotFoundError("Group", groupId);
	const outcome = joinOutcome(group.joinMode);
	if (outcome === "refused") {
		throw new ConflictError("This group isn't taking new people right now.");
	}
	const existing = new Set(
		(
			await db.groupMember.findMany({
				where: { groupId, personId: { in: personIds } },
				select: { personId: true },
			})
		).map((m) => m.personId),
	);
	const fresh = personIds.filter((id) => !existing.has(id));
	if (fresh.length) {
		await db.$transaction(async (tx) => {
			await tx.groupMember.createMany({
				data: fresh.map((personId) => ({
					groupId,
					personId,
					role: "member" as const,
					status: outcome,
					addedByUserId: user.id,
					joinedAt: outcome === "active" ? new Date() : null,
				})),
				skipDuplicates: true,
			});
			await audit(
				{
					actorUserId: user.id,
					action:
						outcome === "active" ? "group.joined" : "group.join_requested",
					entityType: "Group",
					entityId: groupId,
					metadata: { personIds: fresh },
				},
				tx,
			);
		});
	}
	return { status: outcome, added: fresh.length };
}

/** Leave (or cancel a request) for yourself or one of your children. */
export async function _leaveGroup(
	user: AppUser,
	input: unknown,
	today = new Date(),
): Promise<void> {
	const { groupId, personId } = leaveGroupSchema.parse(input);
	const family = await familyFor(user.personId, today);
	requirePermission(user, "group.join", {
		personIds: [personId],
		familyPersonIds: family.map((f) => f.id),
	});
	const m = await db.groupMember.findUnique({
		where: { groupId_personId: { groupId, personId } },
		select: { id: true, status: true },
	});
	if (!m) return;
	await db.$transaction(async (tx) => {
		await tx.groupMember.delete({ where: { id: m.id } });
		await audit(
			{
				actorUserId: user.id,
				action:
					m.status === "pending" ? "group.request_cancelled" : "group.left",
				entityType: "Group",
				entityId: groupId,
				metadata: { personId },
			},
			tx,
		);
	});
}

// ─── Running a group ───────────────────────────────────────────────────────

async function loadMember(memberId: string) {
	const m = await db.groupMember.findUnique({
		where: { id: memberId },
		select: {
			id: true,
			groupId: true,
			personId: true,
			status: true,
			role: true,
			group: { select: { deletedAt: true } },
		},
	});
	if (!m || m.group.deletedAt) throw new NotFoundError("GroupMember", memberId);
	const { resource } = await requireGroup(m.groupId);
	return { m, resource };
}

export async function _decideRequest(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { memberId, approve } = decideRequestSchema.parse(input);
	const { m, resource } = await loadMember(memberId);
	requirePermission(user, "group.lead", resource);
	if (m.status !== "pending") return;
	await db.$transaction(async (tx) => {
		if (approve) {
			await tx.groupMember.update({
				where: { id: memberId },
				data: { status: "active", joinedAt: new Date() },
			});
		} else {
			await tx.groupMember.delete({ where: { id: memberId } });
		}
		await audit(
			{
				actorUserId: user.id,
				action: approve ? "group.request_approved" : "group.request_declined",
				entityType: "Group",
				entityId: m.groupId,
				metadata: { personId: m.personId },
			},
			tx,
		);
	});
}

export async function _removeGroupMember(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { memberId } = memberIdSchema.parse(input);
	const { m, resource } = await loadMember(memberId);
	requirePermission(user, "group.lead", resource);
	// A group's own leader can't remove another leader; staff can.
	if (m.role === "leader") requirePermission(user, "group.edit");
	await db.$transaction(async (tx) => {
		await tx.groupMember.delete({ where: { id: memberId } });
		await audit(
			{
				actorUserId: user.id,
				action: "group.member_removed",
				entityType: "Group",
				entityId: m.groupId,
				metadata: { personId: m.personId },
			},
			tx,
		);
	});
}

export async function _addGroupMember(
	user: AppUser,
	input: unknown,
	today = new Date(),
): Promise<void> {
	const { groupId, personId, role } = addMemberSchema.parse(input);
	requirePermission(user, "group.edit");
	await requireGroup(groupId);
	const person = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: { id: true, birthdate: true },
	});
	if (!person) throw new NotFoundError("Person", personId);
	if (isProtectedMinor(person.birthdate, today)) {
		requirePermission(user, "people.read_minors");
	}
	await db.$transaction(async (tx) => {
		await tx.groupMember.upsert({
			where: { groupId_personId: { groupId, personId } },
			create: {
				groupId,
				personId,
				role,
				status: "active",
				joinedAt: new Date(),
				addedByUserId: user.id,
			},
			update: { role, status: "active", joinedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.member_added",
				entityType: "Group",
				entityId: groupId,
				metadata: { personId, role },
			},
			tx,
		);
	});
}

export async function _setGroupRole(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { memberId, role } = setRoleSchema.parse(input);
	requirePermission(user, "group.edit");
	const { m } = await loadMember(memberId);
	if (m.status !== "active") {
		throw new ConflictError("Approve the request first.");
	}
	await db.$transaction(async (tx) => {
		await tx.groupMember.update({ where: { id: memberId }, data: { role } });
		await audit(
			{
				actorUserId: user.id,
				action: "group.role_changed",
				entityType: "Group",
				entityId: m.groupId,
				metadata: { personId: m.personId, role },
			},
			tx,
		);
	});
}

// ─── Group types ───────────────────────────────────────────────────────────

export async function _saveGroupType(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = groupTypeSchema.parse(input);
	requirePermission(user, "group.manage");
	if (f.id) {
		await db.groupType.update({
			where: { id: f.id },
			data: { name: f.name, description: f.description ?? null },
		});
	} else {
		const last = await db.groupType.aggregate({ _max: { sortOrder: true } });
		await db.groupType.create({
			data: {
				name: f.name,
				description: f.description ?? null,
				sortOrder: (last._max.sortOrder ?? 0) + 1,
			},
		});
	}
}

export async function _setGroupTypeActive(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, isActive } = setGroupTypeActiveSchema.parse(input);
	requirePermission(user, "group.manage");
	await db.groupType.update({ where: { id }, data: { isActive } });
}

// ─── Form wrappers ─────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export type GroupFormState = {
	error?: string;
	field?: string;
	attempt: number;
};

function failure(err: unknown, prev: GroupFormState): GroupFormState {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	const issue = e.error.issues?.[0];
	return {
		error: issue?.message ?? e.error.message,
		field: issue?.path?.[0]?.toString(),
		attempt: (prev?.attempt ?? 0) + 1,
	};
}

function refresh() {
	revalidatePath("/groups", "layout");
	revalidatePath("/my", "layout");
}

/** Send people back to a page in this app only. */
function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	return /^\/(my\/groups|groups)(\/[\w-]+)*(\?[\w=&-]*)?$/.test(b)
		? b
		: fallback;
}

/** Button actions: on a friendly error, go back with ?msg=… instead of crashing. */
async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<unknown>,
): Promise<never> {
	const user = await getCurrentUser();
	const to = back(formData, fallback);
	let msg: string | null = null;
	try {
		await fn(user);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.message;
	}
	refresh();
	redirect(
		msg
			? `${to}${to.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg)}`
			: to,
	);
}

function groupFields(formData: FormData) {
	return {
		name: str(formData, "name"),
		groupTypeId: str(formData, "groupTypeId"),
		description: str(formData, "description"),
		schedule: str(formData, "schedule"),
		location: str(formData, "location"),
		joinMode: str(formData, "joinMode") || "request",
		isListed: formData.get("isListed") === "on",
	};
}

export async function createGroupFormAction(
	prev: GroupFormState,
	formData: FormData,
): Promise<GroupFormState> {
	const user = await getCurrentUser();
	let id: string;
	try {
		({ id } = await _createGroup(user, groupFields(formData)));
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	redirect(`/groups/${id}`);
}

export async function updateGroupFormAction(
	prev: GroupFormState,
	formData: FormData,
): Promise<GroupFormState> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		await _updateGroup(user, { id, ...groupFields(formData) });
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	redirect(`/groups/${id}`);
}

export async function updateGroupAsLeaderFormAction(
	prev: GroupFormState,
	formData: FormData,
): Promise<GroupFormState> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		await _updateGroupAsLeader(user, {
			id,
			description: str(formData, "description"),
			schedule: str(formData, "schedule"),
			location: str(formData, "location"),
			joinMode: str(formData, "joinMode"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	redirect(`/my/groups/${id}`);
}

export async function deleteGroupFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _deleteGroup(user, { groupId: str(formData, "groupId") });
	refresh();
	redirect("/groups");
}

export async function joinGroupFormAction(formData: FormData): Promise<void> {
	const groupId = str(formData, "groupId");
	await run(formData, `/my/groups/${groupId}`, (user) =>
		_joinGroup(user, {
			groupId,
			personIds: formData.getAll("personId").map(String),
		}),
	);
}

export async function leaveGroupFormAction(formData: FormData): Promise<void> {
	const groupId = str(formData, "groupId");
	await run(formData, `/my/groups/${groupId}`, (user) =>
		_leaveGroup(user, { groupId, personId: str(formData, "personId") }),
	);
}

export async function decideRequestFormAction(
	formData: FormData,
): Promise<void> {
	await run(formData, "/groups", (user) =>
		_decideRequest(user, {
			memberId: str(formData, "memberId"),
			approve: str(formData, "approve") === "true",
		}),
	);
}

export async function removeGroupMemberFormAction(
	formData: FormData,
): Promise<void> {
	await run(formData, "/groups", (user) =>
		_removeGroupMember(user, { memberId: str(formData, "memberId") }),
	);
}

export async function addGroupMemberFormAction(
	formData: FormData,
): Promise<void> {
	const groupId = str(formData, "groupId");
	await run(formData, `/groups/${groupId}`, (user) =>
		_addGroupMember(user, {
			groupId,
			personId: str(formData, "personId"),
			role: str(formData, "role") || "member",
		}),
	);
}

export async function setGroupRoleFormAction(
	formData: FormData,
): Promise<void> {
	await run(formData, "/groups", (user) =>
		_setGroupRole(user, {
			memberId: str(formData, "memberId"),
			role: str(formData, "role"),
		}),
	);
}

export async function saveGroupTypeFormAction(
	formData: FormData,
): Promise<void> {
	await run(formData, "/groups/types", (user) =>
		_saveGroupType(user, {
			id: str(formData, "id"),
			name: str(formData, "name"),
			description: str(formData, "description"),
		}),
	);
}

export async function setGroupTypeActiveFormAction(
	formData: FormData,
): Promise<void> {
	await run(formData, "/groups/types", (user) =>
		_setGroupTypeActive(user, {
			id: str(formData, "id"),
			isActive: str(formData, "isActive") === "true",
		}),
	);
}
