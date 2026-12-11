// Zod schemas for facility requests (docs/07 § 52).

import { z } from "zod";

const optional = <T extends z.ZodTypeAny>(s: T) =>
	z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const time = z.string().regex(/^\d{2}:\d{2}$/, "Pick a time.");

/** The public form, as typed. */
export const facilityRequestSchema = z.object({
	name: z.string().trim().min(1, "Enter your name.").max(120),
	email: z.string().trim().toLowerCase().email("Enter a valid email address."),
	phone: z
		.string()
		.trim()
		.regex(/^[\d\s()+.-]{7,30}$/, "Enter a phone number we can call."),
	organization: optional(z.string().trim().max(160)),
	eventName: z.string().trim().min(1, "What's the event called?").max(160),
	description: optional(z.string().trim().max(3000)),
	expectedCount: optional(
		z.coerce
			.number()
			.int("Use a whole number.")
			.min(1, "At least 1.")
			.max(5000, "That's more than the building holds."),
	),
	startDate: day,
	endDate: optional(day),
	startTime: time,
	endTime: time,
	resourceIds: z.array(z.string().min(1)).max(30).default([]),
	notes: optional(z.string().trim().max(3000)),
});
export type FacilityRequestInput = z.infer<typeof facilityRequestSchema>;

export const approveSchema = z.object({
	id: z.string().min(1),
	calendarId: z.string().min(1, "Pick a calendar."),
	eventName: z.string().trim().min(1, "Give the event a name.").max(200),
	isPublic: z.boolean().default(false),
	resourceIds: z.array(z.string().min(1)).max(30).default([]),
	allowConflicts: z.boolean().default(false),
	note: optional(z.string().trim().max(2000)),
});

export const declineSchema = z.object({
	id: z.string().min(1),
	note: optional(z.string().trim().max(2000)),
});
