// Zod input schemas for people actions.

import { z } from "zod";

// ISO calendar date (YYYY-MM-DD). HTML <input type="date"> produces this shape.
const isoDateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

const optionalText = (max: number) =>
	z.string().trim().max(max).nullable().optional();

export const GENDERS = ["male", "female", "unspecified"] as const;
/** What people can pick: Male or Female only (no "Prefer not to say"). */
export const GENDER_CHOICES = ["male", "female"] as const;
export const MARITAL_STATUSES = [
	"single",
	"married",
	"divorced",
	"widowed",
	"unspecified",
] as const;

/** Fields a person may change on their OWN profile (members included). */
const ownProfileFields = {
	firstName: z.string().trim().min(1, "Required").max(100),
	middleName: optionalText(100),
	nickname: optionalText(100),
	lastName: z.string().trim().min(1, "Required").max(100),
	// Email is optional AND may be empty. The form sends "" for blanks; the
	// action coerces to null.
	email: z
		.string()
		.trim()
		.max(200)
		.email("Invalid email.")
		.nullable()
		.optional(),
	phone: optionalText(50),
	birthdate: isoDateSchema.nullable().optional(),
	gender: z.enum(GENDERS).nullable().optional(),
	maritalStatus: z.enum(MARITAL_STATUSES).nullable().optional(),
	anniversary: isoDateSchema.nullable().optional(),
	addressLine1: optionalText(200),
	addressLine2: optionalText(200),
	city: optionalText(100),
	state: optionalText(50),
	postalCode: optionalText(20),
} as const;

/** Everything, for people with People edit access. */
const personFields = {
	...ownProfileFields,
	campusId: z.string().min(1, "Campus is required"),
	membershipStatusId: z.string().min(1).nullable().optional(),
	joinDate: isoDateSchema.nullable().optional(),
} as const;

export const createPersonSchema = z.object(personFields);
export type CreatePersonInput = z.infer<typeof createPersonSchema>;

export const updatePersonSchema = z.object({
	id: z.string().min(1),
	...personFields,
});
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

/**
 * Self-edit: no church-side fields (status, join date, location). Extra keys
 * are stripped, so a member can't sneak them in.
 */
export const updateOwnProfileSchema = z.object({
	id: z.string().min(1),
	...ownProfileFields,
});
export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;

export const softDeletePersonSchema = z.object({
	id: z.string().min(1),
});
export type SoftDeletePersonInput = z.infer<typeof softDeletePersonSchema>;

export const searchPeopleSchema = z.object({
	q: z.string().max(100).optional(),
});
export type SearchPeopleInput = z.infer<typeof searchPeopleSchema>;
