// Zod input schemas for workflows (docs/07 § 65).

import { z } from "zod";
import {
	BODY_MAX,
	DESCRIPTION_MAX,
	MAX_DUE_DAYS,
	NAME_MAX,
	NOTE_MAX,
	STEP_NAME_MAX,
	SUBJECT_MAX,
} from "./rules";

const id = z.string().min(1);
const optionalText = (max: number, msg: string) =>
	z
		.string()
		.trim()
		.max(max, msg)
		.optional()
		.transform((v) => v || null);

/** Every new workflow starts blank (docs/07 § 135). */
export const createWorkflowSchema = z.object({
	name: z.string().trim().max(120).optional(),
});

export const workflowSettingsSchema = z.object({
	id,
	name: z
		.string()
		.trim()
		.min(1, "Give the workflow a name.")
		.max(NAME_MAX, `Keep the name under ${NAME_MAX} characters.`),
	description: optionalText(DESCRIPTION_MAX, "Keep the description shorter."),
	defaultAssigneeUserId: id.nullable(),
});

export const stepSchema = z.object({
	name: z
		.string()
		.trim()
		.min(1, "Name the step.")
		.max(
			STEP_NAME_MAX,
			`Keep the step name under ${STEP_NAME_MAX} characters.`,
		),
	description: optionalText(DESCRIPTION_MAX, "Keep the instructions shorter."),
	kind: z.enum(["task", "email"]),
	dueAfterDays: z.coerce
		.number()
		.int("Use whole days.")
		.min(0, "Use 0 or more days.")
		.max(MAX_DUE_DAYS, `Use ${MAX_DUE_DAYS} days or fewer.`),
	assigneeUserId: id.nullable(),
	emailSubject: optionalText(SUBJECT_MAX, "Keep the subject shorter."),
	emailBody: optionalText(BODY_MAX, "Keep the email shorter."),
});
export const addStepSchema = stepSchema.extend({ workflowId: id });
export const updateStepSchema = stepSchema.extend({ id });
export const moveStepSchema = z.object({ id, dir: z.enum(["up", "down"]) });
export const idSchema = z.object({ id });

export const addCardSchema = z.object({ workflowId: id, personId: id });
export const moveCardSchema = z.object({ id, stepId: id });
export const assignCardSchema = z.object({ id, userId: id.nullable() });
export const noteSchema = z.object({
	id,
	note: z
		.string()
		.trim()
		.min(1, "Type a note.")
		.max(NOTE_MAX, "Keep the note shorter."),
});

/** "Start this workflow when …" (docs/07 § 124). Group/team empty = any. */
export const addTriggerSchema = z
	.object({
		workflowId: id,
		kind: z.enum([
			"tag_added",
			"group_joined",
			"team_joined",
			"first_checkin",
			"new_profile",
		]),
		tagId: id.nullable(),
		groupId: id.nullable(),
		ministryId: id.nullable(),
	})
	.superRefine((v, ctx) => {
		if (v.kind === "tag_added" && !v.tagId)
			ctx.addIssue({ code: "custom", message: "Pick a tag.", path: ["tagId"] });
	})
	.transform((v) => ({
		...v,
		tagId: v.kind === "tag_added" ? v.tagId : null,
		groupId: v.kind === "group_joined" ? v.groupId : null,
		ministryId: v.kind === "team_joined" ? v.ministryId : null,
	}));
