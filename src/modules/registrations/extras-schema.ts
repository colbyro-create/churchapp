// Zod schemas for registrations part 3 (docs/07 § 58): assignments, forms,
// reminders, automations, check-in, email everyone and the download.

import { z } from "zod";

const id = z.string().min(1);
const optional = <T extends z.ZodTypeAny>(s: T) =>
	z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());
const whole = (min: number, max: number, msg: string) =>
	z.coerce.number().int("Whole number, please.").min(min, msg).max(max, msg);

// Assignments
export const assignmentTypeSchema = z.object({
	registrationId: id,
	name: z.string().trim().min(1, "Give it a name, like Cabin.").max(60),
	visibleToAttendees: z.boolean().default(false),
});
export const updateAssignmentTypeSchema = assignmentTypeSchema
	.omit({ registrationId: true })
	.extend({ id });
export const assignmentOptionSchema = z.object({
	typeId: id,
	name: z.string().trim().min(1, "Give it a name, like Cabin A.").max(80),
	capacity: optional(whole(1, 100000, "At least 1.")),
});
export const updateAssignmentOptionSchema = assignmentOptionSchema
	.omit({ typeId: true })
	.extend({ id });
export const idOnlySchema = z.object({ id });
/** optionId "" = take them out of this type. */
export const assignSchema = z.object({
	registrantIds: z.array(id).min(1, "Pick someone.").max(200),
	typeId: id,
	optionId: z.string().max(64).default(""),
});

// Forms (waivers)
export const agreementSchema = z.object({
	registrationId: id,
	title: z.string().trim().min(1, "Give it a title.").max(120),
	body: z.string().trim().min(1, "Write what people agree to.").max(20000),
});
export const updateAgreementSchema = agreementSchema
	.omit({ registrationId: true })
	.extend({ id, isActive: z.boolean().default(true) });

// Reminders
export const reminderSchema = z.object({
	registrationId: id,
	daysBefore: whole(0, 30, "0 to 30 days."),
	message: optional(z.string().trim().max(2000)),
});
export const updateReminderSchema = reminderSchema
	.omit({ registrationId: true })
	.extend({ id });

// Automations
export const automationsSchema = z.object({
	id,
	confirmTagId: z.string().max(64).default(""),
	alertEmails: z.string().max(1200).default(""),
});

// Check-in
export const checkInSchema = z.object({
	id,
	checkedIn: z.boolean(),
});

// Email everyone
export const emailEveryoneSchema = z.object({
	registrationId: id,
	audience: z.enum(["confirmed", "waitlisted", "everyone"]),
	subject: z.string().trim().min(1, "Write a subject.").max(150),
	body: z.string().trim().min(1, "Write a message.").max(5000),
});

// Download
export const exportSchema = z.object({
	registrationId: id,
	includeCancelled: z.boolean().default(false),
});
