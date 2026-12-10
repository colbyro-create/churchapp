// Zod schemas for groups (docs/07 § 37).

import { z } from "zod";

const id = z.string().min(1);
const optional = <T extends z.ZodTypeAny>(s: T) =>
	z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());

export const JOIN_MODES = ["open", "request", "closed"] as const;
export type JoinMode = (typeof JOIN_MODES)[number];

/** Everything about a group (leader app, group.edit / group.manage). */
export const groupFormSchema = z.object({
	name: z.string().trim().min(1, "Give the group a name.").max(120),
	groupTypeId: optional(id),
	description: optional(z.string().trim().max(4000)),
	schedule: optional(z.string().trim().max(200)),
	location: optional(z.string().trim().max(200)),
	joinMode: z.enum(JOIN_MODES).default("request"),
	isListed: z.boolean().default(true),
});
export type GroupForm = z.infer<typeof groupFormSchema>;

export const updateGroupSchema = groupFormSchema.extend({ id });

/**
 * What a group's own leader may change from the members app: how it meets
 * and who can join. Name, type and listing stay with staff.
 */
export const leaderGroupFormSchema = z.object({
	id,
	description: optional(z.string().trim().max(4000)),
	schedule: optional(z.string().trim().max(200)),
	location: optional(z.string().trim().max(200)),
	joinMode: z.enum(JOIN_MODES),
});

export const groupIdSchema = z.object({ groupId: id });
export const memberIdSchema = z.object({ memberId: id });

export const joinGroupSchema = z.object({
	groupId: id,
	personIds: z.array(id).min(1, "Choose who's joining.").max(20),
});

export const leaveGroupSchema = z.object({ groupId: id, personId: id });

export const decideRequestSchema = z.object({
	memberId: id,
	approve: z.boolean(),
});

export const addMemberSchema = z.object({
	groupId: id,
	personId: id,
	role: z.enum(["leader", "member"]).default("member"),
});

export const setRoleSchema = z.object({
	memberId: id,
	role: z.enum(["leader", "member"]),
});

export const groupTypeSchema = z.object({
	id: optional(id),
	name: z.string().trim().min(1, "Give the type a name.").max(80),
	description: optional(z.string().trim().max(500)),
});

export const setGroupTypeActiveSchema = z.object({
	id,
	isActive: z.boolean(),
});

export const JOIN_MODE_LABEL: Record<JoinMode, string> = {
	open: "Anyone can join",
	request: "Ask to join (a leader approves)",
	closed: "Not taking new people",
};
