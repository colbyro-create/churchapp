// What a guest (no account) types to sign up for an event or ask to join a
// group (docs/07 § 55). Adults only: under-18s need a parent with an account.

import { z } from "zod";

const optional = (v: unknown) =>
	typeof v === "string" && v.trim() === "" ? undefined : v;

export const guestSchema = z.object({
	firstName: z.string().trim().min(1, "Enter your first name.").max(80),
	lastName: z.string().trim().min(1, "Enter your last name.").max(80),
	email: z
		.string()
		.trim()
		.toLowerCase()
		.max(200)
		.email("Enter a valid email address."),
	phone: z.preprocess(
		optional,
		z
			.string()
			.trim()
			.regex(/^[\d\s()+.-]{7,30}$/, "That phone number doesn't look right.")
			.optional(),
	),
	adult: z.literal(true, {
		error: "Please confirm you're 18 or older.",
	}),
});

export type GuestInput = z.infer<typeof guestSchema>;
