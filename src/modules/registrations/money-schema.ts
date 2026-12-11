// Zod schemas for registration money (docs/07 § 57): add-ons, discounts,
// scholarships and payments recorded by hand.

import { z } from "zod";

const id = z.string().min(1);
const optional = <T extends z.ZodTypeAny>(s: T) =>
	z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());
/** Typed like "$150" or "75.50"; checked with parseCost. */
const money = z.string().trim().max(20).default("");
const whole = (min: number, max: number, msg: string) =>
	z.coerce.number().int("Whole number, please.").min(min, msg).max(max);

export const addOnSchema = z.object({
	registrationId: id,
	name: z.string().trim().min(1, "Give it a name.").max(80),
	description: optional(z.string().trim().max(500)),
	price: money,
	capacity: optional(whole(1, 100000, "At least 1.")),
});
export const updateAddOnSchema = addOnSchema
	.omit({ registrationId: true })
	.extend({ id });
export const addOnIdSchema = z.object({ id });
export const moveAddOnSchema = z.object({
	id,
	direction: z.enum(["up", "down"]),
});

export const discountSchema = z.object({
	registrationId: id,
	name: z.string().trim().min(1, "Give it a name.").max(80),
	/** Empty = leaders apply it by hand (no code). */
	code: z
		.string()
		.trim()
		.max(40)
		.regex(/^[A-Za-z0-9 _-]*$/, "Letters, numbers and dashes only.")
		.default(""),
	kind: z.enum(["amount", "percent"]),
	/** Dollars for amount, a whole number for percent. */
	value: z.string().trim().min(1, "How much off?").max(20),
	maxUses: optional(whole(1, 100000, "At least 1.")),
	/** Church-local date (YYYY-MM-DD): the code works through that day. */
	expiresOn: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")),
});
export const updateDiscountSchema = discountSchema
	.omit({ registrationId: true })
	.extend({ id });
export const discountIdSchema = z.object({ id });

export const paymentSettingsSchema = z.object({
	id,
	paymentInstructions: optional(z.string().trim().max(2000)),
	scholarshipsEnabled: z.boolean().default(false),
	scholarshipInfo: optional(z.string().trim().max(1000)),
});

export const recordPaymentSchema = z.object({
	submissionId: id,
	kind: z.enum(["payment", "refund"]).default("payment"),
	method: z.enum(["cash", "check", "card", "online", "other"]),
	amount: z.string().trim().min(1, "How much?").max(20),
	receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
	reference: optional(z.string().trim().max(80)),
	note: optional(z.string().trim().max(500)),
});
export const paymentIdSchema = z.object({ id });

export const applyDiscountSchema = z.object({
	submissionId: id,
	discountId: id,
});
export const scholarshipSchema = z.object({
	submissionId: id,
	amount: z.string().trim().min(1, "How much?").max(20),
	note: optional(z.string().trim().max(500)),
});
export const adjustmentIdSchema = z.object({ id });

export const registrantAddOnsSchema = z.object({
	registrantId: id,
	addOnIds: z.array(z.string().max(64)).max(30).default([]),
});
