// Zod schemas for calendar writes (docs/07 § 27).

import { z } from "zod";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const time = z.string().regex(/^\d{2}:\d{2}$/, "Pick a time.");
const optional = <T extends z.ZodTypeAny>(s: T) =>
	z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());

/** The event form, as typed (dates/times are church-local). */
export const eventFormSchema = z.object({
	name: z.string().trim().min(1, "Give the event a name.").max(200),
	calendarId: z.string().min(1, "Pick a calendar."),
	allDay: z.boolean(),
	startDate: day,
	startTime: optional(time),
	endDate: optional(day),
	endTime: optional(time),
	location: optional(z.string().trim().max(200)),
	description: optional(z.string().trim().max(5000)),
	// Repeat (docs/07 § 29)
	repeat: z
		.enum([
			"none",
			"daily",
			"weekdays",
			"weekly",
			"biweekly",
			"monthly_nth",
			"monthly_day",
			"yearly",
			"custom",
		])
		.default("none"),
	days: z.array(z.coerce.number().int().min(0).max(6)).max(7).default([]),
	ends: z.enum(["until", "count"]).default("until"),
	until: optional(day),
	count: optional(
		z.coerce
			.number()
			.int()
			.min(1, "At least once.")
			.max(200, "200 times at most."),
	),
	// Rooms & equipment (docs/07 § 30)
	resourceIds: z.array(z.string().min(1)).max(30).default([]),
	/** Save even though a room is already booked then. */
	allowConflicts: z.boolean().default(false),
	/** Old switch: true = Private (used when `visibility` isn't given). */
	hideFromPublic: z.boolean().default(false),
	/** Private / Link only / Public (docs/07 § 108). */
	visibility: z.enum(["private", "link", "public"]).optional(),
	/** Show in "Featured" on the members app Home (docs/07 § 85). */
	featured: z.boolean().default(false),
});
export type EventForm = z.infer<typeof eventFormSchema>;

/** For a repeating event: change just this one, this and later, or all. */
export const scopeSchema = z.enum(["one", "following", "all"]).default("one");
export type Scope = z.infer<typeof scopeSchema>;

export const updateEventSchema = eventFormSchema.extend({
	id: z.string().min(1),
	scope: scopeSchema,
});

export const deleteEventSchema = z.object({
	id: z.string().min(1),
	scope: scopeSchema,
});

/** Drag to move: new church-local day (and time, for timed events). */
export const moveEventSchema = z.object({
	id: z.string().min(1),
	date: day,
	time: optional(time),
	/** Move even though a room is booked at the new time. */
	force: z.boolean().default(false),
});

const hex = z
	.string()
	.trim()
	.regex(/^#[0-9a-fA-F]{6}$/, "Pick a color.")
	.transform((v) => v.toUpperCase());

export const calendarSchema = z.object({
	name: z.string().trim().min(1, "Name the calendar.").max(60),
	color: hex,
});

export const updateCalendarSchema = calendarSchema.extend({
	id: z.string().min(1),
});

export const setCalendarActiveSchema = z.object({
	id: z.string().min(1),
	isActive: z.boolean(),
});

export const setCalendarPublicSchema = z.object({
	id: z.string().min(1),
	isPublic: z.boolean(),
	/** Also change its upcoming events (docs/07 § 108): Private → Public when
	 * making it public, Public → Private when making it private. Link only
	 * events are left alone. */
	alsoUpcoming: z.boolean().optional(),
});

export const setCalendarApprovalSchema = z.object({
	id: z.string().min(1),
	requiresApproval: z.boolean(),
});

/** Approve or turn down a pending event (its whole series). */
export const decideEventSchema = z.object({
	id: z.string().min(1),
	decision: z.enum(["approve", "reject"]),
	note: optional(z.string().trim().max(500)),
});

// ─── Rooms & equipment ─────────────────────────────────────────────────────

export const resourceSchema = z.object({
	name: z.string().trim().min(1, "Name the room or item.").max(80),
	kind: z.enum(["room", "equipment"]).default("room"),
	capacity: optional(
		z.coerce
			.number()
			.int("Whole number, please.")
			.min(1, "At least 1.")
			.max(100000),
	),
	notes: optional(z.string().trim().max(500)),
});

export const updateResourceSchema = resourceSchema.extend({
	id: z.string().min(1),
});

export const setResourceActiveSchema = z.object({
	id: z.string().min(1),
	isActive: z.boolean(),
});
