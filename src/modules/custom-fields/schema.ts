import { z } from "zod";
import { FIELD_TYPES } from "./values";

const name = z
	.string()
	.trim()
	.min(1, "Give the field a name.")
	.max(60, "Keep field names under 60 characters.");
const options = z.array(z.string().min(1).max(60)).max(50);

export const createFieldSchema = z
	.object({
		name,
		fieldType: z.enum(FIELD_TYPES),
		options: options.default([]),
		memberEditable: z.boolean().default(false),
	})
	.refine((f) => f.fieldType !== "choice" || f.options.length >= 2, {
		message: "A choice field needs at least two choices.",
		path: ["options"],
	});

export const updateFieldSchema = z.object({
	fieldId: z.string().min(1),
	name,
	/** Only used for choice fields. Existing answers are kept. */
	options: options.default([]),
	memberEditable: z.boolean(),
});

export const setFieldActiveSchema = z.object({
	fieldId: z.string().min(1),
	isActive: z.boolean(),
});

/** Answers for one person: fieldId → raw text (blank clears). */
export const setFieldValuesSchema = z.object({
	personId: z.string().min(1),
	values: z.record(z.string().min(1), z.string().max(2000)),
});
