// Zod input schemas for people actions.
//
// Phase 3b fields only: firstName, lastName, email, phone, campusId, birthdate.
// gender / maritalStatus / householdId / photoR2Key arrive in later phases
// when their UI exists.

import { z } from "zod";

// ISO calendar date (YYYY-MM-DD). HTML <input type="date"> produces this shape.
const isoDateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

const personFields = {
	firstName: z.string().min(1, "Required").max(100),
	lastName: z.string().min(1, "Required").max(100),
	// Email is optional AND may be empty. The form sends "" for blanks; the
	// action coerces to null. Use a refinement that accepts empty strings.
	email: z.string().max(200).email("Invalid email.").nullable().optional(),
	phone: z.string().max(50).nullable().optional(),
	campusId: z.string().min(1, "Campus is required"),
	birthdate: isoDateSchema.nullable().optional(),
} as const;

export const createPersonSchema = z.object(personFields);
export type CreatePersonInput = z.infer<typeof createPersonSchema>;

export const updatePersonSchema = z.object({
	id: z.string().min(1),
	...personFields,
});
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

export const softDeletePersonSchema = z.object({
	id: z.string().min(1),
});
export type SoftDeletePersonInput = z.infer<typeof softDeletePersonSchema>;

export const searchPeopleSchema = z.object({
	q: z.string().max(100).optional(),
});
export type SearchPeopleInput = z.infer<typeof searchPeopleSchema>;
