// Groups for the Claude connector (docs/07 § 105): list them, add a type,
// add a group with its details. Uses the same internal functions as the
// leader app's buttons, so the same checks and audit apply. Adding is
// safe to repeat: a type or group whose name already exists is reused,
// never doubled.

import { type MeetingFields, scheduleText } from "@/modules/groups/rules";
import "server-only";
import { z } from "zod";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	_createGroup,
	_saveGroupType,
	_updateGroupSection,
} from "@/modules/groups/actions";
import {
	groupFormSchema,
	meetingSchema,
	promoteSchema,
} from "@/modules/groups/schema";

const sameName = (name: string) => ({
	equals: name.trim(),
	mode: "insensitive" as const,
});

export async function listGroupsForAssistant(user: AppUser) {
	requirePermission(user, "group.view");
	const [types, groups] = await Promise.all([
		db.groupType.findMany({
			where: { isActive: true },
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true, description: true },
		}),
		db.group.findMany({
			where: { deletedAt: null },
			orderBy: { name: "asc" },
			select: {
				id: true,
				name: true,
				groupType: { select: { name: true } },
				visibility: true,
				joinMode: true,
				schedule: true,
				meetsEvery: true,
				meetsDay: true,
				meetsStart: true,
				meetsEnd: true,
				location: true,
				_count: {
					select: { members: { where: { status: "active" } } },
				},
			},
		}),
	]);
	return {
		types,
		groups: groups.map((g) => ({
			id: g.id,
			name: g.name,
			type: g.groupType?.name ?? null,
			visibility: g.visibility,
			whoCanJoin: g.joinMode,
			schedule: scheduleText({
				meetsEvery: g.meetsEvery as MeetingFields["meetsEvery"],
				meetsDay: g.meetsDay,
				meetsStart: g.meetsStart,
				meetsEnd: g.meetsEnd,
				schedule: g.schedule,
			}),
			location: g.location,
			members: g._count.members,
		})),
	};
}

export async function addGroupType(
	user: AppUser,
	input: { name: string; description?: string },
): Promise<{ id: string; created: boolean }> {
	requirePermission(user, "group.manage");
	const found = await db.groupType.findFirst({
		where: { name: sameName(input.name) },
		select: { id: true },
	});
	if (found) return { id: found.id, created: false };
	await _saveGroupType(user, input);
	const made = await db.groupType.findFirst({
		where: { name: sameName(input.name) },
		orderBy: { createdAt: "desc" },
		select: { id: true },
	});
	if (!made) throw new Error("The group type wasn't saved.");
	return { id: made.id, created: true };
}

export type NewGroupInput = {
	name: string;
	groupTypeId?: string;
	description?: string;
	contactEmail?: string;
	joinMode?: "open" | "request" | "closed";
	visibility?: "public" | "link" | "private";
	meetsEvery?: "weekly" | "biweekly" | "monthly";
	meetsDay?: number;
	meetsStart?: string;
	meetsEnd?: string;
	schedule?: string;
	locationType?: "physical" | "virtual";
	location?: string;
	address?: string;
	virtualUrl?: string;
};

export async function addGroup(
	user: AppUser,
	input: NewGroupInput,
): Promise<{ id: string; created: boolean }> {
	requirePermission(user, "group.manage");
	const found = await db.group.findFirst({
		where: { name: sameName(input.name), deletedAt: null },
		select: { id: true },
	});
	if (found) return { id: found.id, created: false };

	// Check every part before saving anything, so a bad detail never
	// leaves a half-made group behind.
	const base = groupFormSchema.parse({
		name: input.name,
		groupTypeId: input.groupTypeId,
		description: input.description,
		joinMode: input.joinMode ?? "request",
		visibility: input.visibility ?? "public",
	});
	const promote = {
		description: input.description,
		contactEmail: input.contactEmail,
		showLeaders: true,
		showSchedule: true,
	};
	const meeting = {
		meetsEvery: input.meetsEvery,
		meetsDay: input.meetsDay,
		meetsStart: input.meetsStart,
		meetsEnd: input.meetsEnd,
		schedule: input.schedule,
		locationType: input.locationType ?? "physical",
		location: input.location,
		address: input.address,
		virtualUrl: input.virtualUrl,
	};
	promoteSchema.parse({ id: "check", ...promote });
	meetingSchema.parse({ id: "check", ...meeting });

	const { id } = await _createGroup(user, base);
	await _updateGroupSection(user, "promote", { id, ...promote });
	await _updateGroupSection(user, "meeting", { id, ...meeting });
	return { id, created: true };
}

/** Zod shapes for the connector's group tools. */
export const groupTypeInput = {
	name: z.string().trim().min(1).max(80),
	description: z.string().trim().max(500).optional(),
};
