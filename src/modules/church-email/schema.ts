import { z } from "zod";
import { BODY_MAX, GREETING_KINDS, SUBJECT_MAX } from "./rules";

const subject = z
	.string()
	.trim()
	.min(1, "Add a subject.")
	.max(SUBJECT_MAX, `Keep the subject under ${SUBJECT_MAX} characters.`);
const body = z
	.string()
	.trim()
	.min(1, "Write the message.")
	.max(BODY_MAX, "That message is too long.");

export const saveGreetingSchema = z.object({
	kind: z.enum(GREETING_KINDS),
	enabled: z.boolean(),
	subject,
	body,
});

export const sendListEmailSchema = z.object({
	listId: z.string().min(1, "Pick a list."),
	subject,
	body,
});

export const testEmailSchema = z.object({
	subject,
	body,
	/** "list" or a greeting kind — decides what {years} etc. become. */
	kind: z.enum(["list", ...GREETING_KINDS]),
});

export const emailSettingSchema = z.object({
	token: z.string().min(20).max(100),
	stop: z.boolean(),
});
