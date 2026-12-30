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
import { after } from "next/server";
import { z } from "zod";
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
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { siteOrigin } from "@/lib/site-origin";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { guestPersonId, parseGuest } from "@/modules/guests/record";
import { _createMyRecord } from "@/modules/people/self-record";
import { familyFor } from "@/modules/registrations/family";
import {
	applyJoinTag,
	releaseJoinTag,
	requestAlertLater,
	welcomeLater,
} from "./automations";
import { loadGroupResource } from "./queries";
import { crossedAlert, enrollment, joinOutcome } from "./rules";
import {
	addMemberSchema,
	automationsSchema,
	availabilitySchema,
	basicsSchema,
	decideRequestSchema,
	groupFormSchema,
	groupIdSchema,
	groupTagIdSchema,
	groupTagSchema,
	groupTypeSchema,
	joinGroupSchema,
	joinTagSchema,
	leaderGroupFormSchema,
	leaveGroupSchema,
	meetingSchema,
	memberIdSchema,
	promoteSchema,
	setGroupTagsSchema,
	setGroupTypeActiveSchema,
	setRoleSchema,
} from "./schema";
import { clearPastMembers, setSessionsForNewGroup } from "./sessions";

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

/** Today's date in the church's time zone, "YYYY-MM-DD". */
async function churchToday(now: Date): Promise<string> {
	const { timezone } = await getChurchPlace();
	return now.toLocaleDateString("en-CA", { timeZone: timezone });
}

async function activeCount(groupId: string): Promise<number> {
	return db.groupMember.count({
		where: { groupId, status: "active", person: { deletedAt: null } },
	});
}

/**
 * After people are let in: email the group's leaders and contact when the
 * group goes over its alert number. Sent after the response; never fails
 * the action.
 */
async function alertIfOver(groupId: string, before: number) {
	if (!emailEnabled()) return;
	const g = await db.group.findUnique({
		where: { id: groupId },
		select: {
			name: true,
			alertAtCount: true,
			contactEmail: true,
			members: {
				where: { role: "leader", status: "active" },
				select: { person: { select: { email: true } } },
			},
		},
	});
	if (!g) return;
	const after_ = await activeCount(groupId);
	if (!crossedAlert(g.alertAtCount, before, after_)) return;
	const to = new Set(
		[g.contactEmail, ...g.members.map((m) => m.person.email)].filter(
			(e): e is string => !!e,
		),
	);
	const link = `${await siteOrigin()}/groups/${groupId}`;
	for (const email of to) {
		after(() =>
			sendEmail({
				to: email,
				subject: `${g.name} now has ${after_} people`,
				text: `${g.name} has gone over ${g.alertAtCount} people (now ${after_}).\n\nYou may want to close it to new people or start another group.\n\n${link}\n\n— Heart City Church`,
			}),
		);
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
				joinMode: f.joinMode,
				visibility: f.visibility,
				isListed: f.visibility === "public",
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

export type GroupSection = "basics" | "promote" | "meeting" | "availability";

function meetingData(f: {
	meetsEvery?: "weekly" | "biweekly" | "monthly";
	meetsDay?: number;
	meetsStart?: string;
	meetsEnd?: string;
	schedule?: string;
	locationType: "physical" | "virtual";
	location?: string;
	address?: string;
	virtualUrl?: string;
}) {
	return {
		meetsEvery: f.meetsEvery ?? null,
		meetsDay: f.meetsEvery ? (f.meetsDay ?? null) : null,
		meetsStart: f.meetsStart ?? null,
		meetsEnd: f.meetsStart ? (f.meetsEnd ?? null) : null,
		schedule: f.schedule ?? null,
		locationType: f.locationType,
		location: f.location ?? null,
		address: f.locationType === "physical" ? (f.address ?? null) : null,
		virtualUrl: f.locationType === "virtual" ? (f.virtualUrl ?? null) : null,
	};
}

/** Save one Settings section (leader app, group.edit). */
export async function _updateGroupSection(
	user: AppUser,
	section: GroupSection,
	input: unknown,
): Promise<void> {
	let id: string;
	let data: Record<string, unknown>;
	if (section === "basics") {
		const f = basicsSchema.parse(input);
		requirePermission(user, "group.edit");
		await assertTypeOk(f.groupTypeId);
		id = f.id;
		data = { name: f.name, groupTypeId: f.groupTypeId ?? null };
	} else if (section === "promote") {
		const f = promoteSchema.parse(input);
		requirePermission(user, "group.edit");
		id = f.id;
		data = {
			description: f.description ?? null,
			contactEmail: f.contactEmail ?? null,
			showLeaders: f.showLeaders,
			showSchedule: f.showSchedule,
		};
	} else if (section === "meeting") {
		const f = meetingSchema.parse(input);
		requirePermission(user, "group.edit");
		id = f.id;
		data = meetingData(f);
	} else {
		const f = availabilitySchema.parse(input);
		requirePermission(user, "group.edit");
		id = f.id;
		data = {
			joinMode: f.joinMode,
			closedMessage: f.closedMessage ?? null,
			autoCloseOn: f.autoCloseOn
				? new Date(`${f.autoCloseOn}T00:00:00Z`)
				: null,
			closeAtCount: f.closeAtCount ?? null,
			alertAtCount: f.alertAtCount ?? null,
			visibility: f.visibility,
			isListed: f.visibility === "public",
			membersConfidential: f.membersConfidential,
		};
	}
	await requireGroup(id);
	await db.$transaction(async (tx) => {
		await tx.group.update({ where: { id }, data });
		await audit(
			{
				actorUserId: user.id,
				action: "group.updated",
				entityType: "Group",
				entityId: id,
				metadata: { section },
			},
			tx,
		);
	});
}

/**
 * Meeting time, place and join settings. Group leaders no longer change
 * these from the members app (docs/07 § 145): staff only (group.edit).
 */
export async function _updateGroupAsLeader(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, ...f } = leaderGroupFormSchema.parse(input);
	await requireGroup(id);
	requirePermission(user, "group.edit");
	await db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id },
			data: {
				description: f.description ?? null,
				...meetingData(f),
				joinMode: f.joinMode,
				closedMessage: f.closedMessage ?? null,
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
	if (group.everyone) {
		throw new ConflictError(
			"The church prayer group can't be deleted. You can rename it or change its description instead.",
		);
	}
	await db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id: groupId },
			data: { deletedAt: new Date() },
		});
		await releaseJoinTag(tx, groupId);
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
	// Private groups: people are added by a leader, never join themselves.
	if (group.visibility === "private") throw new NotFoundError("Group", groupId);
	const before = await activeCount(groupId);
	const state = enrollment(
		{
			joinMode: group.joinMode,
			autoCloseOn: group.autoCloseOn?.toISOString().slice(0, 10) ?? null,
			closeAtCount: group.closeAtCount,
		},
		before,
		await churchToday(today),
	);
	if (!state.open) {
		throw new ConflictError(
			group.closedMessage || "This group isn't taking new people right now.",
		);
	}
	const outcome = joinOutcome(state.mode);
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
			if (outcome === "active") {
				await applyJoinTag(tx, groupId, fresh, user.id);
				await clearPastMembers(tx, groupId, fresh);
			}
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
	if (outcome === "active" && fresh.length) {
		await alertIfOver(groupId, before);
		welcomeLater(groupId, fresh);
	} else if (fresh.length) {
		requestAlertLater(groupId, user.personId, fresh);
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
		if (m.status === "active") await releaseJoinTag(tx, groupId, [personId]);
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
	const before = await activeCount(m.groupId);
	await db.$transaction(async (tx) => {
		if (approve) {
			await tx.groupMember.update({
				where: { id: memberId },
				data: { status: "active", joinedAt: new Date() },
			});
			await applyJoinTag(tx, m.groupId, [m.personId], user.id);
			await clearPastMembers(tx, m.groupId, [m.personId]);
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
	if (approve) {
		await alertIfOver(m.groupId, before);
		welcomeLater(m.groupId, [m.personId]);
	}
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
		if (m.status === "active") {
			await releaseJoinTag(tx, m.groupId, [m.personId]);
		}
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
	const before = await activeCount(groupId);
	const was = await db.groupMember.findUnique({
		where: { groupId_personId: { groupId, personId } },
		select: { status: true },
	});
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
		await applyJoinTag(tx, groupId, [personId], user.id);
		await clearPastMembers(tx, groupId, [personId]);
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
	await alertIfOver(groupId, before);
	if (was?.status !== "active" && role === "member") {
		welcomeLater(groupId, [personId]);
	}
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

// ─── Automations (docs/07 § 44) ────────────────────────────────────────────

/** Welcome note + "tell leaders about requests": the group's leaders or staff. */
export async function _saveGroupAutomations(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = automationsSchema.parse(input);
	const { resource } = await requireGroup(f.id);
	requirePermission(user, "group.lead", resource);
	await db.$transaction(async (tx) => {
		await tx.group.update({
			where: { id: f.id },
			data: {
				welcomeOn: f.welcomeOn,
				welcomeMessage: f.welcomeMessage ?? null,
				notifyLeadersOfRequests: f.notifyLeadersOfRequests,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.updated",
				entityType: "Group",
				entityId: f.id,
				metadata: { section: "automations" },
			},
			tx,
		);
	});
}

/**
 * Choose the tag everyone in the group gets (or none). Tags this group gave
 * under the old choice come off; everyone in the group now gets the new one.
 * Tags given by hand are never touched.
 */
export async function _setGroupJoinTag(
	user: AppUser,
	input: unknown,
): Promise<{ added: number; removed: number }> {
	const f = joinTagSchema.parse(input);
	requirePermission(user, "group.edit");
	requirePermission(user, "tags.apply");
	const { group } = await requireGroup(f.id);
	const next = f.joinTagId ?? null;
	const current = await db.group.findUniqueOrThrow({
		where: { id: f.id },
		select: { joinTagId: true },
	});
	if (current.joinTagId === next) return { added: 0, removed: 0 };
	if (next) {
		const tag = await db.tag.findFirst({
			where: { id: next, isActive: true },
			select: { id: true },
		});
		if (!tag) {
			throw new ValidationError("Choose a tag from the list.", [
				{ path: ["joinTagId"], message: "Unknown tag" },
			]);
		}
	}
	return db.$transaction(async (tx) => {
		const removed = await releaseJoinTag(tx, f.id);
		await tx.group.update({ where: { id: f.id }, data: { joinTagId: next } });
		const active = await tx.groupMember.findMany({
			where: { groupId: f.id, status: "active", person: { deletedAt: null } },
			select: { personId: true },
		});
		const added = await applyJoinTag(
			tx,
			f.id,
			active.map((a) => a.personId),
			user.id,
		);
		await audit(
			{
				actorUserId: user.id,
				action: "group.join_tag_set",
				entityType: "Group",
				entityId: f.id,
				metadata: { name: group.name, tagId: next, added, removed },
			},
			tx,
		);
		return { added, removed };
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

// ─── Group tags ────────────────────────────────────────────────────────────

/** Create a tag (group.manage). Same category + name twice is refused. */
export async function _saveGroupTag(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = groupTagSchema.parse(input);
	requirePermission(user, "group.manage");
	const category = f.category ?? null;
	const clash = await db.groupTag.findFirst({
		where: {
			category:
				category === null ? null : { equals: category, mode: "insensitive" },
			name: { equals: f.name, mode: "insensitive" },
			...(f.id ? { NOT: { id: f.id } } : {}),
		},
		select: { id: true },
	});
	if (clash) throw new ConflictError("That tag already exists.");
	if (f.id) {
		await db.groupTag.update({
			where: { id: f.id },
			data: { category, name: f.name },
		});
		return { id: f.id };
	}
	return db.groupTag.create({
		data: { category, name: f.name },
		select: { id: true },
	});
}

export async function _deleteGroupTag(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { tagId } = groupTagIdSchema.parse(input);
	requirePermission(user, "group.manage");
	await db.groupTag.deleteMany({ where: { id: tagId } });
}

/** Replace a group's tags (group.edit). */
export async function _setGroupTags(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { groupId, tagIds } = setGroupTagsSchema.parse(input);
	requirePermission(user, "group.edit");
	await requireGroup(groupId);
	const known = await db.groupTag.findMany({
		where: { id: { in: tagIds } },
		select: { id: true },
	});
	await db.$transaction(async (tx) => {
		await tx.groupTagLink.deleteMany({ where: { groupId } });
		await tx.groupTagLink.createMany({
			data: known.map((t) => ({ groupId, tagId: t.id })),
		});
		await audit(
			{
				actorUserId: user.id,
				action: "group.tags_changed",
				entityType: "Group",
				entityId: groupId,
				metadata: { tagIds: known.map((t) => t.id) },
			},
			tx,
		);
	});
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

function bool(formData: FormData, name: string): boolean {
	return formData.get(name) === "on";
}

function meetingFields(formData: FormData) {
	return {
		meetsEvery: str(formData, "meetsEvery"),
		meetsDay: str(formData, "meetsDay"),
		meetsStart: str(formData, "meetsStart"),
		meetsEnd: str(formData, "meetsEnd"),
		schedule: str(formData, "schedule"),
		locationType: str(formData, "locationType") || "physical",
		location: str(formData, "location"),
		address: str(formData, "address"),
		virtualUrl: str(formData, "virtualUrl"),
	};
}

export async function createGroupFormAction(
	prev: GroupFormState,
	formData: FormData,
): Promise<GroupFormState> {
	const user = await getCurrentUser();
	let id: string;
	try {
		({ id } = await _createGroup(user, {
			name: str(formData, "name"),
			groupTypeId: str(formData, "groupTypeId"),
			description: str(formData, "description"),
			joinMode: str(formData, "joinMode") || "request",
			visibility: str(formData, "visibility") || "public",
		}));
		await setSessionsForNewGroup(
			user,
			id,
			formData.getAll("sessionId").map(String),
		);
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	redirect(`/groups/${id}/settings`);
}

export type SectionFormState = GroupFormState & { saved?: number };

/** One Settings card. Stays on the page and says "Saved". */
export async function saveGroupSectionFormAction(
	prev: SectionFormState,
	formData: FormData,
): Promise<SectionFormState> {
	const user = await getCurrentUser();
	const section = str(formData, "section") as GroupSection;
	const id = str(formData, "id");
	const input =
		section === "basics"
			? {
					id,
					name: str(formData, "name"),
					groupTypeId: str(formData, "groupTypeId"),
				}
			: section === "promote"
				? {
						id,
						description: str(formData, "description"),
						contactEmail: str(formData, "contactEmail"),
						showLeaders: bool(formData, "showLeaders"),
						showSchedule: bool(formData, "showSchedule"),
					}
				: section === "meeting"
					? { id, ...meetingFields(formData) }
					: section === "availability"
						? {
								id,
								joinMode: str(formData, "joinMode"),
								closedMessage: str(formData, "closedMessage"),
								autoCloseOn: bool(formData, "autoClose")
									? str(formData, "autoCloseOn")
									: "",
								closeAtCount: bool(formData, "closeAt")
									? str(formData, "closeAtCount")
									: "",
								alertAtCount: bool(formData, "alertAt")
									? str(formData, "alertAtCount")
									: "",
								visibility: str(formData, "visibility"),
								membersConfidential: bool(formData, "membersConfidential"),
							}
						: null;
	if (!input) return { ...prev, error: "Unknown section." };
	try {
		await _updateGroupSection(user, section, input);
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	return { attempt: prev.attempt + 1, saved: Date.now() };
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
			...meetingFields(formData),
			joinMode: str(formData, "joinMode"),
			closedMessage: str(formData, "closedMessage"),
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

/**
 * QR join for a first-time guest (docs/07 § 45): make their Visitor record,
 * then join (or ask to join) like anyone else.
 */
export async function _joinAsNewPerson(
	user: AppUser,
	input: {
		groupId: string;
		firstName: string;
		lastName: string;
		phone: string;
	},
	today = new Date(),
): Promise<{ status: "active" | "pending"; added: number }> {
	const { groupId, ...record } = input;
	const { group } = await requireGroup(groupId);
	if (group.visibility === "private") throw new NotFoundError("Group", groupId);
	const personId = await _createMyRecord(user, record, "group-join");
	return _joinGroup(
		{ ...user, personId },
		{ groupId, personIds: [personId] },
		today,
	);
}

/**
 * Guest asks to join (docs/07 § 55): no account, public or link-only
 * groups that are taking people. Always a request a leader approves, even
 * for "anyone can join" groups — members see each other's contact details
 * and the meeting address once they're in. Not the church-wide prayer
 * group (that needs an account). Not audited (no account to name).
 */
export async function _guestJoinGroup(
	input: { groupId: string; guest: unknown },
	now = new Date(),
): Promise<{ status: "pending" | "already" }> {
	const guest = parseGuest(input.guest);
	const groupId = z.string().min(1).max(64).parse(input.groupId);
	const { group } = await requireGroup(groupId);
	if (group.visibility === "private" || group.everyone) {
		throw new NotFoundError("Group", groupId);
	}
	const state = enrollment(
		{
			joinMode: group.joinMode,
			autoCloseOn: group.autoCloseOn?.toISOString().slice(0, 10) ?? null,
			closeAtCount: group.closeAtCount,
		},
		await activeCount(groupId),
		await churchToday(now),
	);
	if (!state.open || joinOutcome(state.mode) === "refused") {
		throw new ConflictError(
			group.closedMessage || "This group isn't taking new people right now.",
		);
	}
	const personId = await guestPersonId(guest, now);
	const existing = await db.groupMember.findUnique({
		where: { groupId_personId: { groupId, personId } },
		select: { id: true },
	});
	if (existing) return { status: "already" };
	await db.groupMember.create({
		data: { groupId, personId, role: "member", status: "pending" },
	});
	requestAlertLater(groupId, personId, [personId]);
	return { status: "pending" };
}

export type GuestJoinState = {
	attempt: number;
	error?: string;
	values?: Record<string, string>;
	done?: "pending" | "already";
};

/** Public guest form on /join/[id]. */
export async function guestJoinGroupFormAction(
	prev: GuestJoinState,
	formData: FormData,
): Promise<GuestJoinState> {
	const attempt = (prev?.attempt ?? 0) + 1;
	const values: Record<string, string> = {};
	for (const [k, v] of formData.entries())
		if (typeof v === "string" && k !== "website") values[k] = v;
	// A filled-in hidden field means a bot: pretend it worked, save nothing.
	if (str(formData, "website")) return { attempt, done: "pending" };
	try {
		const r = await _guestJoinGroup({
			groupId: str(formData, "groupId"),
			guest: {
				firstName: str(formData, "firstName"),
				lastName: str(formData, "lastName"),
				email: str(formData, "email"),
				phone: str(formData, "phone"),
				adult: formData.get("adult") === "on",
			},
		});
		refresh();
		return { attempt, done: r.status };
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		return {
			attempt,
			error: e.error.issues?.[0]?.message ?? e.error.message,
			values,
		};
	}
}

export async function joinAsNewPersonFormAction(
	formData: FormData,
): Promise<void> {
	const groupId = str(formData, "groupId");
	await run(formData, `/my/groups/${groupId}`, (user) =>
		_joinAsNewPerson(user, {
			groupId,
			firstName: str(formData, "firstName"),
			lastName: str(formData, "lastName"),
			phone: str(formData, "phone"),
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

export async function saveGroupTagFormAction(
	formData: FormData,
): Promise<void> {
	await run(formData, "/groups/tags", (user) =>
		_saveGroupTag(user, {
			id: str(formData, "id"),
			category: str(formData, "category"),
			name: str(formData, "name"),
		}),
	);
}

export async function deleteGroupTagFormAction(
	formData: FormData,
): Promise<void> {
	await run(formData, "/groups/tags", (user) =>
		_deleteGroupTag(user, { tagId: str(formData, "tagId") }),
	);
}

export async function setGroupTagsFormAction(
	prev: SectionFormState,
	formData: FormData,
): Promise<SectionFormState> {
	const user = await getCurrentUser();
	try {
		await _setGroupTags(user, {
			groupId: str(formData, "groupId"),
			tagIds: formData.getAll("tagId").map(String),
		});
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	return { attempt: prev.attempt + 1, saved: Date.now() };
}

export async function saveGroupAutomationsFormAction(
	prev: SectionFormState,
	formData: FormData,
): Promise<SectionFormState> {
	const user = await getCurrentUser();
	try {
		await _saveGroupAutomations(user, {
			id: str(formData, "id"),
			welcomeOn: bool(formData, "welcomeOn"),
			welcomeMessage: str(formData, "welcomeMessage"),
			notifyLeadersOfRequests: bool(formData, "notifyLeadersOfRequests"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	refresh();
	return { attempt: prev.attempt + 1, saved: Date.now() };
}

export type JoinTagFormState = SectionFormState & {
	added?: number;
	removed?: number;
};

export async function setGroupJoinTagFormAction(
	prev: JoinTagFormState,
	formData: FormData,
): Promise<JoinTagFormState> {
	const user = await getCurrentUser();
	try {
		const r = await _setGroupJoinTag(user, {
			id: str(formData, "id"),
			joinTagId: str(formData, "joinTagId"),
		});
		refresh();
		return { attempt: prev.attempt + 1, saved: Date.now(), ...r };
	} catch (err) {
		return failure(err, prev);
	}
}
