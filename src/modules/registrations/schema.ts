// Zod schemas for registrations (docs/07 § 31).

import { z } from "zod";

const id = z.string().min(1);
const optional = <T extends z.ZodTypeAny>(s: T) =>
	z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());
/** Church-local date + time from <input type="datetime-local">. */
const localDateTime = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time.");

export const createRegistrationSchema = z.object({ eventId: id });

export const registrationSettingsSchema = z.object({
	id,
	capacity: optional(
		z.coerce
			.number()
			.int("Whole number, please.")
			.min(1, "At least 1 spot.")
			.max(100000),
	),
	waitlistEnabled: z.boolean().default(true),
	opensAt: optional(localDateTime),
	closesAt: optional(localDateTime),
	mode: z.enum(["person", "family"]).default("person"),
	/** Typed like "$25" or "12.50"; checked with parseCost. */
	cost: z.string().trim().max(20).default(""),
	instructions: optional(z.string().trim().max(2000)),
});
export type RegistrationSettings = z.infer<typeof registrationSettingsSchema>;

export const setRegistrationClosedSchema = z.object({
	id,
	isClosed: z.boolean(),
});

export const deleteRegistrationSchema = z.object({ id });

export const questionSchema = z.object({
	registrationId: id,
	label: z.string().trim().min(1, "Write the question.").max(200),
	kind: z.enum(["text", "choice", "yesno"]).default("text"),
	/** Choices, one per line (or comma-separated). */
	options: z.string().max(2000).default(""),
	required: z.boolean().default(false),
});

export const updateQuestionSchema = questionSchema
	.omit({ registrationId: true })
	.extend({ id });

export const questionIdSchema = z.object({ id });

export const moveQuestionSchema = z.object({
	id,
	direction: z.enum(["up", "down"]),
});

/** Answers by person id, then question id. */
const answers = z
	.record(z.string(), z.record(z.string(), z.string().max(1000)))
	.default({});

export const signUpSchema = z.object({
	registrationId: id,
	personIds: z.array(id).min(1, "Pick who's coming.").max(30),
	answers,
});

/** Guest sign-up: the guest's details are checked by guests/schema. */
export const guestSignUpSchema = z.object({
	registrationId: id,
	guest: z.unknown(),
	answers,
});

export const addRegistrantsSchema = signUpSchema.extend({
	/** Leaders can confirm people even when it's full. */
	force: z.boolean().default(false),
});

export const registrantIdSchema = z.object({ id });

/** Split typed choices into a clean, de-duplicated list. */
export function splitOptions(text: string): string[] {
	const parts = text
		.split(/\r?\n|,/)
		.map((s) => s.trim())
		.filter(Boolean)
		.map((s) => s.slice(0, 100));
	return [...new Set(parts)].slice(0, 30);
}
