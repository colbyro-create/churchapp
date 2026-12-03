import { z } from "zod";

const email = z
	.string()
	.trim()
	.toLowerCase()
	.min(1, "Enter your email address.")
	.max(254)
	.email("Enter a valid email address.");

export const signInWithPasswordSchema = z.object({
	email,
	password: z.string().min(1, "Enter your password.").max(200),
	next: z.string().optional(),
});

export const sendMagicLinkSchema = z.object({
	email,
	next: z.string().optional(),
});

export type AuthFormState = {
	status: "idle" | "error" | "sent";
	message?: string;
};
