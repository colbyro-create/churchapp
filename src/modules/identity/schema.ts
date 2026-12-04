// Zod input schemas for identity actions.
//
// Phase 7 exposes only `updateUserRole`. Rows are created on first Supabase
// sign-in. This schema stays minimal intentionally.

import { z } from "zod";

export const appRoleSchema = z.enum(["admin", "planner", "member"]);
export type AppRoleInput = z.infer<typeof appRoleSchema>;

export const updateUserRoleSchema = z.object({
	userId: z.string().min(1),
	newRole: appRoleSchema,
});
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
