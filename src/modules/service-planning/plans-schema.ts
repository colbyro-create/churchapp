// Zod schemas for service types, templates and team needs (docs/07 § 59).

import { z } from "zod";

const id = z.string().min(1);
const name = z
	.string()
	.trim()
	.min(1, "Give it a name.")
	.max(80, "Keep it under 80 characters.");
const time = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 10:00.")
	.nullable()
	.optional();
const kind = z.enum([
	"header",
	"segment",
	"song",
	"media",
	"scripture",
	"note",
	"announcement",
]);

export const serviceTypeSchema = z.object({
	name,
	defaultTime: time,
	defaultLengthMinutes: z.coerce
		.number()
		.int()
		.min(5, "At least 5 minutes.")
		.max(720, "At most 12 hours.")
		.nullable()
		.optional(),
	location: z.string().trim().max(200).nullable().optional(),
});

export const updateServiceTypeSchema = serviceTypeSchema.extend({ id });

export const setActiveSchema = z.object({ id, active: z.boolean() });

/** Teams that serve at a type (docs/07 § 60); empty = every team. */
export const typeTeamsSchema = z.object({
	serviceTypeId: id,
	teamIds: z.array(id).max(100),
});

export const createTemplateSchema = z.object({ serviceTypeId: id, name });

export const templateFromPlanSchema = z.object({ planId: id, name });

export const renameTemplateSchema = z.object({
	id,
	name,
	notes: z.string().trim().max(2000).nullable().optional(),
});

export const idSchema = z.object({ id });

/** `length` is what was typed ("5:00"); the action turns it into seconds. */
export const templateItemSchema = z.object({
	templateId: id,
	itemType: kind,
	title: z.string().trim().min(1, "Give it a title.").max(200),
	length: z.string().max(10).nullable().optional(),
	notes: z.string().trim().max(2000).nullable().optional(),
});

export const updateTemplateItemSchema = templateItemSchema
	.omit({ templateId: true })
	.extend({ id });

export const moveSchema = z.object({ id, direction: z.enum(["up", "down"]) });

export const needSchema = z.object({
	positionId: id,
	needed: z.coerce
		.number()
		.int("Use a whole number.")
		.min(0, "Use 0 to 50.")
		.max(50, "Use 0 to 50."),
});

export const templateNeedSchema = needSchema.extend({ templateId: id });
export const planNeedSchema = needSchema.extend({ planId: id });

/** The + / − "Needed" buttons (docs/07 § 151). */
export const stepPlanNeedSchema = z.object({
	planId: id,
	positionId: id,
	delta: z.coerce.number().int().min(-1).max(1),
});

export const quickItemSchema = z.object({
	planId: id,
	itemType: kind,
	title: z.string().trim().min(1, "Give it a title.").max(200),
	length: z.string().max(10).nullable().optional(),
});
