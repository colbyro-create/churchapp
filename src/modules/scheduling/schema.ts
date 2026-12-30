// Zod input schemas for teams, rosters and blockouts (docs/07 § 47).

import { z } from "zod";

const id = z.string().min(1);
const name = z
	.string()
	.trim()
	.min(1, "Give it a name.")
	.max(80, "Keep the name under 80 characters.");
const dayKey = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")
	.refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Pick a date.");

export const createTeamSchema = z.object({ name });
export const renameTeamSchema = z.object({ id, name });
export const setActiveSchema = z.object({ id, active: z.boolean() });
/** Leaders of this team may edit plans' order of service (docs/07 § 95). */
export const editsPlansSchema = z.object({ id, on: z.boolean() });
export const addPositionSchema = z.object({ teamId: id, name });
export const renamePositionSchema = z.object({ id, name });
export const volunteerSchema = z.object({ positionId: id, personId: id });

/** Several single days at once (docs/07 § 150). */
export const addBlockoutDaysSchema = z.object({
	days: z
		.array(dayKey)
		.min(1, "Tap at least one date.")
		.max(60, "Pick fewer dates at a time."),
	note: z
		.string()
		.trim()
		.max(200, "Keep the note short.")
		.optional()
		.transform((v) => v || null),
});

export const addBlockoutSchema = z.object({
	/** Leave out for your own. */
	personId: id.optional(),
	startsOn: dayKey,
	endsOn: dayKey,
	note: z
		.string()
		.trim()
		.max(200, "Keep the note short.")
		.optional()
		.transform((v) => v || null),
});
export const removeBlockoutSchema = z.object({ id });

export const teamSettingsSchema = z.object({
	id,
	declineMode: z.enum(["leader", "replacement", "open_to_team", "auto"]),
	signupsOn: z.boolean(),
	/** Show this team in the members app for sign-ups (docs/07 § 61). */
	acceptsRequests: z.boolean().optional(),
	/** List this team in the members app at all (docs/07 § 107). */
	showInApp: z.boolean().optional(),
});
export const replacementSchema = z.object({
	assignmentId: id,
	/** Leave out to decline without picking anyone. */
	replacementPersonId: id.optional(),
});
export const claimSpotSchema = z.object({ planId: id, positionId: id });

/** How often someone wants to serve (docs/07 § 60); null = no limit. */
export const frequencySchema = z.object({
	personId: id,
	maxPerMonth: z.number().int().min(1).max(8).nullable(),
});

/** "Fill open spots": the picks the leader kept ticked. */
export const fillSchema = z.object({
	planIds: z.array(id).min(1).max(16),
	picks: z
		.array(z.object({ planId: id, positionId: id, personId: id }))
		.max(300),
});
