// Zod input schemas for identity actions.
//
// Role changes and per-module grants (docs/07 § 3.4). User rows are created
// on first Supabase sign-in.

import { z } from "zod";

export const appRoleSchema = z.enum([
	"admin",
	"staff",
	"planner",
	"leader",
	"volunteer",
	"member",
]);
export type AppRoleInput = z.infer<typeof appRoleSchema>;

export const updateUserRoleSchema = z.object({
	userId: z.string().min(1),
	newRole: appRoleSchema,
});
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;

export const APP_MODULES = [
	"people",
	"services",
	"calendar",
	"registrations",
	"groups",
	"prayer",
	"checkins",
	"present",
	"kids",
] as const;
const grantChoice = z.enum(["none", "view", "edit", "manage"]);

/** Full set of module levels for one user; "none" removes the grant. */
export const setModuleGrantsSchema = z.object({
	userId: z.string().min(1),
	grants: z.object({
		people: grantChoice,
		services: grantChoice,
		calendar: grantChoice,
		registrations: grantChoice,
		groups: grantChoice,
		prayer: grantChoice,
		checkins: grantChoice,
		present: grantChoice,
		kids: grantChoice,
	}),
});
export type SetModuleGrantsInput = z.infer<typeof setModuleGrantsSchema>;

/** Roles an admin can invite into. Members sign themselves up. */
export const inviteRoleSchema = z.enum([
	"admin",
	"staff",
	"leader",
	"volunteer",
]);

export const createInviteSchema = z.object({
	email: z.string().trim().toLowerCase().email("Enter a valid email address"),
	role: inviteRoleSchema,
});
export type CreateInviteInput = z.infer<typeof createInviteSchema>;

export const revokeInviteSchema = z.object({ inviteId: z.string().min(1) });
