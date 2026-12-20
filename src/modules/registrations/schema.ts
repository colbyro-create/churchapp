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

/** Private / Link only / Public (docs/07 § 108). */
export const setRegistrationVisibilitySchema = z.object({
	id: z.string().min(1),
	visibility: z.enum(["private", "link", "public"]),
});

/** Publish a draft, or take it back to a draft (docs/07 § 97). */
export const publishRegistrationSchema = z.object({
	id,
	published: z.boolean(),
});

export const deleteRegistrationSchema = z.object({ id });

export const archiveRegistrationSchema = z.object({
	id,
	archived: z.boolean(),
});

export const questionSchema = z.object({
	registrationId: id,
	label: z.string().trim().min(1, "Write the question.").max(200),
	kind: z
		.enum([
			"text",
			"long_text",
			"choice",
			"checkboxes",
			"yesno",
			"number",
			"date",
			"phone",
			"email",
			"address",
		])
		.default("text"),
	/** Choices, one per line (or comma-separated). */
	options: z.string().max(2000).default(""),
	required: z.boolean().default(false),
	/** attendee = each person; registration = once per sign-up. */
	scope: z.enum(["attendee", "registration"]).default("attendee"),
});

export const updateQuestionSchema = questionSchema
	.omit({ registrationId: true, scope: true })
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

/** personId → selection type id (docs/07 § 56). */
const selections = z.record(z.string(), z.string().max(64)).default({});
/** questionId → answer, for once-per-sign-up questions. */
const submissionAnswers = z
	.record(z.string(), z.string().max(1000))
	.default({});

/** personId → add-on ids (docs/07 § 57). */
const addOns = z
	.record(z.string(), z.array(z.string().max(64)).max(30))
	.default({});
/** Typed discount code, help-paying request (docs/07 § 57). */
const moneyExtras = {
	discountCode: z.string().trim().max(40).default(""),
	scholarshipRequested: z.boolean().default(false),
	scholarshipNote: optional(
		z.string().trim().max(1000),
	) /** Forms agreed to and the typed signature (docs/07 § 58). */,
	agreement: z
		.object({
			signedName: z.string().trim().max(120).default(""),
			agreed: z.array(z.string().max(64)).max(20).default([]),
		})
		.optional(),
};

export const signUpSchema = z.object({
	registrationId: id,
	personIds: z.array(id).min(1, "Pick who's coming.").max(30),
	answers,
	selections,
	submissionAnswers,
	addOns,
	...moneyExtras,
});

/** Guest sign-up: the guest's details are checked by guests/schema. */
export const guestSignUpSchema = z.object({
	registrationId: id,
	guest: z.unknown(),
	answers,
	/** The guest's selection type, if the registration has them. */
	selectionTypeId: z.string().max(64).optional(),
	submissionAnswers,
	addOnIds: z.array(z.string().max(64)).max(30).default([]),
	...moneyExtras,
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

// ─── Selection types (docs/07 § 56) ────────────────────────────────────────

export const selectionTypeSchema = z.object({
	registrationId: id,
	name: z.string().trim().min(1, "Give it a name.").max(80),
	description: optional(z.string().trim().max(500)),
	/** Typed like "$150" or "75.50"; checked with parseCost. */
	price: z.string().trim().max(20).default(""),
	capacity: optional(
		z.coerce
			.number()
			.int("Whole number, please.")
			.min(1, "At least 1 spot.")
			.max(100000),
	),
	leadersOnly: z.boolean().default(false),
	/** Typed like "12" (age) or "K" / "6" (grade); checked with parseLimit. */
	minAge: z.string().trim().max(10).default(""),
	maxAge: z.string().trim().max(10).default(""),
	minGrade: z.string().trim().max(15).default(""),
	maxGrade: z.string().trim().max(15).default(""),
});

export const updateSelectionTypeSchema = selectionTypeSchema
	.omit({ registrationId: true })
	.extend({ id });

export const selectionTypeIdSchema = z.object({ id });

export const moveSelectionTypeSchema = z.object({
	id,
	direction: z.enum(["up", "down"]),
});

export const confirmationMessageSchema = z.object({
	id,
	message: optional(z.string().trim().max(4000)),
});

export const changeSelectionSchema = z.object({
	id,
	/** Empty = Standard (only when the registration has no types). */
	selectionTypeId: z.string().max(64).default(""),
});

/** A registration's own details (docs/07 § 79). */
export const registrationAboutSchema = z.object({
	name: z.string().trim().max(160).default(""),
	description: optional(z.string().trim().max(5000)),
	location: optional(z.string().trim().max(300)),
	startDate: z.string().trim().max(10).default(""),
	startTime: z.string().trim().max(5).default(""),
	endDate: z.string().trim().max(10).default(""),
	endTime: z.string().trim().max(5).default(""),
	showInApp: z.boolean().default(true),
	guestsAllowed: z.boolean().default(false),
	featured: z.boolean().default(false),
});
export const ABOUT_PARTS = ["basics", "dates", "visibility"] as const;
export type AboutPart = (typeof ABOUT_PARTS)[number];

export const updateRegistrationAboutSchema = registrationAboutSchema.extend({
	id,
	/**
	 * Which parts this form edits (docs/07 § 97: Basics, Date & calendar and
	 * Publish each save their own). Left out = all of them.
	 */
	parts: z
		.array(z.enum(ABOUT_PARTS))
		.min(1)
		.default([...ABOUT_PARTS]),
});

// ─── Approval (docs/07 § 114) ──────────────────────────────────────────────

export const submissionIdSchema = z.object({ id });

export const declineSubmissionSchema = z.object({
	id,
	note: optional(z.string().trim().max(1000)),
});

export const requiresApprovalSchema = z.object({ id, on: z.boolean() });

export const ticketCheckInSchema = z.object({
	code: z.string().trim().min(1).max(20),
	registrantIds: z.array(id).max(50).optional(),
});
