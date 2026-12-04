"use server";

// Sign-in / sign-out server actions (Supabase Auth).
//
// These run BEFORE anyone is signed in, so they have no requirePermission
// call and no permission-matrix row — that's deliberate (docs/07 § 3.2).
// They never touch app data: Supabase checks the credentials, and the local
// user row (with its role) is resolved later by getCurrentUser().
//
// Error messages are generic on purpose so the form can't be used to find
// out which emails have accounts. Supabase rate-limits these endpoints.

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
	type AuthFormState,
	sendMagicLinkSchema,
	signInWithPasswordSchema,
	verifyEmailCodeSchema,
} from "./schema";

async function siteOrigin(): Promise<string> {
	const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
	if (configured && URL.canParse(configured)) {
		return new URL(configured).origin;
	}
	const h = await headers();
	const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
	const proto =
		h.get("x-forwarded-proto") ??
		(host.startsWith("localhost") ? "http" : "https");
	return `${proto}://${host}`;
}

function firstIssue(error: { issues: { message: string }[] }): string {
	return error.issues[0]?.message ?? "Check the form and try again.";
}

export async function signInWithPasswordAction(
	_prev: AuthFormState,
	formData: FormData,
): Promise<AuthFormState> {
	const parsed = signInWithPasswordSchema.safeParse({
		email: formData.get("email"),
		password: formData.get("password"),
		next: formData.get("next") ?? undefined,
	});
	if (!parsed.success) {
		return { status: "error", message: firstIssue(parsed.error) };
	}

	const supabase = await createSupabaseServerClient();
	const { error } = await supabase.auth.signInWithPassword({
		email: parsed.data.email,
		password: parsed.data.password,
	});
	if (error) {
		if (error.status === 429) {
			return {
				status: "error",
				message: "Too many attempts. Please wait a few minutes and try again.",
			};
		}
		return {
			status: "error",
			message:
				"That email and password don't match. Try again or use an email link.",
		};
	}
	redirect(safeNextPath(parsed.data.next));
}

export async function sendMagicLinkAction(
	_prev: AuthFormState,
	formData: FormData,
): Promise<AuthFormState> {
	const parsed = sendMagicLinkSchema.safeParse({
		email: formData.get("email"),
		next: formData.get("next") ?? undefined,
	});
	if (!parsed.success) {
		return { status: "error", message: firstIssue(parsed.error) };
	}

	const next = safeNextPath(parsed.data.next);
	const origin = await siteOrigin();
	const supabase = await createSupabaseServerClient();
	const { error } = await supabase.auth.signInWithOtp({
		email: parsed.data.email,
		options: {
			// Members may create their own account this way; it always starts
			// as role "member". Leader roles are granted only by an admin.
			shouldCreateUser: true,
			emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(next)}`,
		},
	});
	if (error) {
		// Shown in Vercel → Logs. Never shown to the visitor (no account hints).
		console.error("[auth] magic link send failed", {
			status: error.status,
			code: error.code,
			message: error.message,
		});
	}
	if (error?.status === 429) {
		return {
			status: "error",
			message: "Too many requests. Please wait a few minutes and try again.",
		};
	}
	// Same answer whether or not the address has an account.
	return {
		status: "sent",
		email: parsed.data.email,
		message: `If ${parsed.data.email} can sign in, an email is on its way. Check your inbox (and spam folder).`,
	};
}

/**
 * Sign in with the one-time code from the sign-in email. Works on any device
 * — unlike the link, it doesn't need to be opened in the same browser that
 * asked for it.
 */
export async function verifyEmailCodeAction(
	_prev: AuthFormState,
	formData: FormData,
): Promise<AuthFormState> {
	const parsed = verifyEmailCodeSchema.safeParse({
		email: formData.get("email"),
		code: formData.get("code"),
		next: formData.get("next") ?? undefined,
	});
	if (!parsed.success) {
		return {
			status: "error",
			email: String(formData.get("email") ?? ""),
			message: firstIssue(parsed.error),
		};
	}
	const supabase = await createSupabaseServerClient();
	const { error } = await supabase.auth.verifyOtp({
		email: parsed.data.email,
		token: parsed.data.code,
		type: "email",
	});
	if (error) {
		return {
			status: "error",
			email: parsed.data.email,
			message:
				error.status === 429
					? "Too many attempts. Please wait a few minutes and try again."
					: "That code didn't work. It may have expired — check the newest email or send a new one.",
		};
	}
	redirect(safeNextPath(parsed.data.next));
}

export async function signOutAction(): Promise<void> {
	const supabase = await createSupabaseServerClient();
	await supabase.auth.signOut();
	redirect("/sign-in");
}
