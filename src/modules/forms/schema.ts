// Zod input schemas for forms (docs/07 § 64).

import { z } from "zod";
import { HELP_MAX, LABEL_MAX, TITLE_MAX } from "./rules";

const id = z.string().min(1);
const optionalText = (max: number, msg: string) =>
	z
		.string()
		.trim()
		.max(max, msg)
		.optional()
		.transform((v) => v || null);

export const fieldTypeSchema = z.enum([
	"short_text",
	"long_text",
	"email",
	"phone",
	"date",
	"number",
	"choice",
	"checkboxes",
	"yes_no",
	"heading",
]);
export const personFieldSchema = z.enum([
	"first_name",
	"last_name",
	"email",
	"phone",
	"birthdate",
]);

export const createFormSchema = z.object({
	template: z.enum(["connect", "serve", "baptism", "blank"]),
});

export const formSettingsSchema = z.object({
	id,
	title: z
		.string()
		.trim()
		.min(1, "Give the form a title.")
		.max(TITLE_MAX, `Keep the title under ${TITLE_MAX} characters.`),
	description: optionalText(2000, "Keep the description shorter."),
	confirmationMessage: optionalText(
		1000,
		"Keep the thank-you message shorter.",
	),
	isOpen: z.boolean(),
	requireSignIn: z.boolean(),
	notifyStaff: z.boolean(),
	tagId: id.nullable(),
	workflowId: id.nullable().default(null),
});

export const fieldSchema = z.object({
	label: z
		.string()
		.trim()
		.min(1, "Type the question.")
		.max(LABEL_MAX, `Keep the question under ${LABEL_MAX} characters.`),
	help: optionalText(HELP_MAX, "Keep the help text shorter."),
	type: fieldTypeSchema,
	optionsText: z.string().max(10000).default(""),
	required: z.boolean(),
	mapsTo: personFieldSchema.nullable(),
});
export const addFieldSchema = fieldSchema.extend({ formId: id });
export const updateFieldSchema = fieldSchema.extend({ id });
export const moveFieldSchema = z.object({ id, dir: z.enum(["up", "down"]) });
export const idSchema = z.object({ id });
export const submissionStatusSchema = z.object({
	id,
	status: z.enum(["new", "reviewed"]),
});
export const submitSchema = z.object({
	formId: id,
	answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
	/** Signed-out senders confirm they're 18 or older to get a record. */
	adult: z.boolean().default(false),
});
