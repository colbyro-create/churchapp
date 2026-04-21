// Zod input schemas for campus actions.
//
// Every campus write action parses its input with one of these as the first
// statement. Unparsed input from a form, route handler, or test is never
// trusted.

import { z } from "zod";

// Slug rule: URL-safe, lowercase, hyphenated. Matches docs/02 § Campus entity.
const slugSchema = z
	.string()
	.min(1)
	.max(50)
	.regex(
		/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/,
		"Slug must be lowercase letters, digits, or hyphens (no leading/trailing hyphen).",
	);

export const createCampusSchema = z.object({
	name: z.string().min(1).max(100),
	slug: slugSchema,
	address: z.string().max(500).nullable().optional(),
	timezone: z.string().min(1).max(100),
	isDefault: z.boolean().optional(),
});
export type CreateCampusInput = z.infer<typeof createCampusSchema>;

export const updateCampusSchema = z.object({
	id: z.string().min(1),
	name: z.string().min(1).max(100),
	slug: slugSchema,
	address: z.string().max(500).nullable().optional(),
	timezone: z.string().min(1).max(100),
});
export type UpdateCampusInput = z.infer<typeof updateCampusSchema>;

export const setDefaultCampusSchema = z.object({
	id: z.string().min(1),
});
export type SetDefaultCampusInput = z.infer<typeof setDefaultCampusSchema>;

export const toggleCampusActiveSchema = z.object({
	id: z.string().min(1),
	isActive: z.boolean(),
});
export type ToggleCampusActiveInput = z.infer<typeof toggleCampusActiveSchema>;
