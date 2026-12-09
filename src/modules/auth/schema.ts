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

export const verifyEmailCodeSchema = z.object({
	email,
	code: z
		.string()
		.transform((v) => v.replace(/\s+/g, ""))
		.pipe(z.string().regex(/^\d{6,10}$/, "Enter the code from the email.")),
	next: z.string().optional(),
});

export const requestPasswordResetSchema = z.object({ email });

export const changePasswordSchema = z
	.object({
		password: z
			.string()
			.min(8, "Use at least 8 characters.")
			.max(72, "Use 72 characters or fewer."),
		confirm: z.string(),
	})
	.refine((v) => v.password === v.confirm, {
		message: "The two passwords don't match.",
		path: ["confirm"],
	});

export type AuthFormState = {
	status: "idle" | "error" | "sent";
	message?: string;
	/** The address a link/code was sent to (so the code step can use it). */
	email?: string;
};

export const totpCodeSchema = z.object({
	factorId: z.string().min(1),
	code: z
		.string()
		.transform((v) => v.replace(/\s+/g, ""))
		.pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your app")),
	next: z.string().optional(),
});

export type TotpEnrollment =
	| { status: "idle" }
	| { status: "error"; message: string }
	| { status: "ready"; factorId: string; qrCode: string; secret: string };
