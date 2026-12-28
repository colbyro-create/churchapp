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
	"single_checkbox",
	"dropdown",
	"address",
]);
export const personFieldSchema = z.enum([
	"first_name",
	"last_name",
	"email",
	"phone",
	"birthdate",
	"gender",
	"marital_status",
	"anniversary",
	"address",
]);

/** Every new form starts blank (docs/07 § 135): name + email only. */
export const createFormSchema = z.object({
	title: z.string().trim().max(TITLE_MAX).optional(),
});

// ─── Builder (docs/07 § 135) ───────────────────────────────────────────────

export const paletteFieldSchema = z.object({
	formId: id,
	key: z.enum([
		"p_phone",
		"p_address",
		"p_birthdate",
		"p_gender",
		"p_marital",
		"p_anniversary",
		"w_single",
		"w_checkboxes",
		"w_dropdown",
		"b_text",
		"b_paragraph",
		"b_single",
		"b_checkboxes",
		"b_choice",
		"b_dropdown",
		"b_yes_no",
		"b_date",
		"b_number",
		"b_heading",
	]),
});

export const saveFieldSchema = z.object({
	id,
	label: z
		.string()
		.trim()
		.min(1, "Type the question.")
		.max(LABEL_MAX, `Keep the question under ${LABEL_MAX} characters.`),
	help: optionalText(HELP_MAX, "Keep the help text shorter."),
	required: z.boolean(),
	options: z.array(z.string()).max(100).default([]),
	workflowMap: z.record(z.string(), z.string()).nullable().default(null),
	showIf: z
		.object({ fieldId: id, values: z.array(z.string()).min(1).max(40) })
		.nullable()
		.default(null),
});

export const reorderFieldsSchema = z.object({
	formId: id,
	ids: z.array(id).max(200),
});

export const formBasicsSchema = z.object({
	id,
	title: z
		.string()
		.trim()
		.min(1, "Give the form a title.")
		.max(TITLE_MAX, `Keep the title under ${TITLE_MAX} characters.`),
	description: optionalText(2000, "Keep the description shorter."),
});

/** Any part of a form's settings; parts left out stay as they are. */
export const formSettingsSchema = z.object({
	id,
	title: z
		.string()
		.trim()
		.min(1, "Give the form a title.")
		.max(TITLE_MAX, `Keep the title under ${TITLE_MAX} characters.`)
		.optional(),
	description: optionalText(2000, "Keep the description shorter.").optional(),
	confirmationMessage: optionalText(
		1000,
		"Keep the thank-you message shorter.",
	).optional(),
	isOpen: z.boolean().optional(),
	requireSignIn: z.boolean().optional(),
	notifyStaff: z.boolean().optional(),
	tagId: id.nullable().optional(),
	workflowId: id.nullable().optional(),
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
