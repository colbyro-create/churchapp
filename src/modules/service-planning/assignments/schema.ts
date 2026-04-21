// Zod input schemas for assignment actions.
//
// All three schemas are deliberately flat — no nested resource shapes, just
// the minimal inputs the caller provides. Permissions and FK validation
// happen in the action layer where the DB is available.

import { z } from "zod";

export const assignmentStatusSchema = z.enum([
	"unconfirmed",
	"confirmed",
	"declined",
]);

/**
 * Create or replace an assignment. Unique constraint (planId, teamPositionId)
 * means "assigning" twice at the same position replaces the prior assignment —
 * see `_assignPerson` in actions.ts.
 */
export const assignPersonSchema = z.object({
	planId: z.string().min(1),
	teamPositionId: z.string().min(1),
	personId: z.string().min(1),
});
export type AssignPersonInput = z.infer<typeof assignPersonSchema>;

export const unassignPersonSchema = z.object({
	id: z.string().min(1),
});
export type UnassignPersonInput = z.infer<typeof unassignPersonSchema>;

/**
 * Member confirms/declines their own assignment; staff can do the same on any
 * assignment. Resource-scoping for members is enforced in the action, using
 * the loaded assignment's `personId` as the resource shape.
 */
export const respondToAssignmentSchema = z.object({
	assignmentId: z.string().min(1),
	response: z.enum(["confirmed", "declined"]),
	notes: z.string().max(2000).nullable().optional(),
});
export type RespondToAssignmentInput = z.infer<
	typeof respondToAssignmentSchema
>;
