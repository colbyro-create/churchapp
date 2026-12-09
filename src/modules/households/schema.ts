// Zod input schemas for household actions.
import { z } from "zod";

export const HOUSEHOLD_ROLES = [
	"head",
	"spouse",
	"adult",
	"child",
	"other",
] as const;
export type HouseholdRoleValue = (typeof HOUSEHOLD_ROLES)[number];

export const HOUSEHOLD_ROLE_LABEL: Record<HouseholdRoleValue, string> = {
	head: "Head of household",
	spouse: "Spouse",
	adult: "Adult",
	child: "Child",
	other: "Other",
};

const id = z.string().min(1);
const role = z.enum(HOUSEHOLD_ROLES);

export const createHouseholdSchema = z.object({ personId: id });
export const renameHouseholdSchema = z.object({
	householdId: id,
	name: z.string().trim().min(1, "Required").max(120),
});
export const addHouseholdMemberSchema = z.object({
	householdId: id,
	personId: id,
	role,
});
export const setHouseholdRoleSchema = z.object({
	householdId: id,
	personId: id,
	role,
});
export const removeHouseholdMemberSchema = z.object({
	householdId: id,
	personId: id,
});

/** Roles that count as a household's grown-ups for family editing. */
export const ADULT_HOUSEHOLD_ROLES: ReadonlyArray<HouseholdRoleValue> = [
	"head",
	"spouse",
	"adult",
];

export const addChildSchema = z.object({
	householdId: id,
	firstName: z.string().trim().min(1, "Required").max(100),
	lastName: z.string().trim().min(1, "Required").max(100),
	birthdate: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
		.nullable()
		.optional(),
	gender: z.enum(["male", "female", "unspecified"]).nullable().optional(),
});
