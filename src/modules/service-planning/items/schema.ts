// Zod schemas for order-of-service item actions.
//
// `planItemTypeSchema` mirrors the Prisma `PlanItemType` enum; Zod validates
// the shape of untrusted input before it hits the DB. Order index is
// *always* server-managed — clients never submit it (no field in the input
// schemas).

import { z } from "zod";

export const planItemTypeSchema = z.enum([
	"song",
	"scripture",
	"segment",
	"note",
	"announcement",
	"header",
	"media",
]);
export type PlanItemTypeInput = z.infer<typeof planItemTypeSchema>;

const itemFields = {
	itemType: planItemTypeSchema,
	title: z.string().min(1, "Required").max(200),
	notes: z.string().max(5000).nullable().optional(),
	// Duration in seconds. 0..86400 (one day). Coerce so FormData strings work.
	durationSeconds: z.coerce
		.number()
		.int()
		.min(0, "Must be \u2265 0")
		.max(86400, "Must be \u2264 86400 (one day)")
		.nullable()
		.optional(),
	refScripture: z.string().max(200).nullable().optional(),
	refSongId: z.string().max(100).nullable().optional(),
} as const;

/** Add: the plan id comes from the route, server assigns orderIndex. */
export const addPlanItemSchema = z.object({
	planId: z.string().min(1),
	...itemFields,
});
export type AddPlanItemInput = z.infer<typeof addPlanItemSchema>;

/** Update: item id identifies the row; orderIndex is NOT updatable here. */
export const updatePlanItemSchema = z.object({
	id: z.string().min(1),
	...itemFields,
});
export type UpdatePlanItemInput = z.infer<typeof updatePlanItemSchema>;

export const removePlanItemSchema = z.object({
	id: z.string().min(1),
});
export type RemovePlanItemInput = z.infer<typeof removePlanItemSchema>;

export const reorderPlanItemSchema = z.object({
	id: z.string().min(1),
	direction: z.enum(["up", "down"]),
});
export type ReorderPlanItemInput = z.infer<typeof reorderPlanItemSchema>;

/** Drag to a spot (docs/07 § 113): the item's new place, 0 = first. */
export const movePlanItemSchema = z.object({
	id: z.string().min(1).max(40),
	toIndex: z.number().int().min(0).max(1000),
});
export type MovePlanItemInput = z.infer<typeof movePlanItemSchema>;
