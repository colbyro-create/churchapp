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
