"use server";

// Sign-in / sign-out server actions (Supabase Auth).
//
// The sign-in / reset actions run BEFORE anyone is signed in, so they have no
// requirePermission call and no permission-matrix row — that's deliberate
// (docs/07 § 3.2). changePasswordAction runs signed in and checks
// `account.password_change`.
// They never touch app data: Supabase checks the credentials, and the local
// user row (with its role) is resolved later by getCurrentUser().
//
// Error messages are generic on purpose so the form can't be used to find
// out which emails have accounts. Supabase rate-limits these endpoints, and
// so do we (src/lib/auth/rate-limit.ts): every attempt is recorded in
// auth_attempts, and too many for one email or network address are refused
// before Supabase is even asked. Refused attempts are not recorded, so the
// wait ends when the oldest counted attempt leaves the window.

import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import {
	checkAuthAttempt,
	currentClientIp,
	recordAuthAttempt,
} from "@/lib/auth/attempts";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { tooManyMessage } from "@/lib/auth/rate-limit";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { siteOrigin } from "@/lib/site-origin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
	type AuthFormState,
	changePasswordSchema,
	requestPasswordResetSchema,
	sendMagicLinkSchema,
	signInWithPasswordSchema,
	type TotpEnrollment,
	totpCodeSchema,
	verifyEmailCodeSchema,
} from "./schema";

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

	const ip = await currentClientIp();
	const gate = await checkAuthAttempt("password", parsed.data.email, ip);
	if (!gate.allowed) {
		return { status: "error", message: tooManyMessage(gate.retryAfterMinutes) };
	}

	const supabase = await createSupabaseServerClient();
	const { error } = await supabase.auth.signInWithPassword({
		email: parsed.data.email,
		password: parsed.data.password,
	});
	await recordAuthAttempt("password", parsed.data.email, ip, !error);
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
				"That email and password don't match. Try again, or tap “Forgot password?”.",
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

	const ip = await currentClientIp();
	const gate = await checkAuthAttempt("email_send", parsed.data.email, ip);
	if (!gate.allowed) {
		return { status: "error", message: tooManyMessage(gate.retryAfterMinutes) };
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
	await recordAuthAttempt("email_send", parsed.data.email, ip, !error);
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
	const ip = await currentClientIp();
	const gate = await checkAuthAttempt("email_code", parsed.data.email, ip);
	if (!gate.allowed) {
		return {
			status: "error",
			email: parsed.data.email,
			message: tooManyMessage(gate.retryAfterMinutes),
		};
	}
	const supabase = await createSupabaseServerClient();
	const { error } = await supabase.auth.verifyOtp({
		email: parsed.data.email,
		token: parsed.data.code,
		type: "email",
	});
	await recordAuthAttempt("email_code", parsed.data.email, ip, !error);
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

/** Email a "reset your password" link. Same answer whether or not the address has an account. */
export async function requestPasswordResetAction(
	_prev: AuthFormState,
	formData: FormData,
): Promise<AuthFormState> {
	const parsed = requestPasswordResetSchema.safeParse({
		email: formData.get("email"),
	});
	if (!parsed.success) {
		return { status: "error", message: firstIssue(parsed.error) };
	}
	const ip = await currentClientIp();
	const gate = await checkAuthAttempt("password_reset", parsed.data.email, ip);
	if (!gate.allowed) {
		return { status: "error", message: tooManyMessage(gate.retryAfterMinutes) };
	}
	const origin = await siteOrigin();
	const supabase = await createSupabaseServerClient();
	const { error } = await supabase.auth.resetPasswordForEmail(
		parsed.data.email,
		{ redirectTo: `${origin}/auth/confirm?next=/account/password` },
	);
	await recordAuthAttempt("password_reset", parsed.data.email, ip, !error);
	if (error) {
		console.error("[auth] password reset send failed", {
			status: error.status,
			code: error.code,
			message: error.message,
		});
		if (error.status === 429) {
			return {
				status: "error",
				message:
					"Too many emails sent recently. Please wait a while and try again.",
			};
		}
	}
	return {
		status: "sent",
		email: parsed.data.email,
		message: `If ${parsed.data.email} has an account, a reset link is on its way. Open it on this device.`,
	};
}

/** Set or change the signed-in person's own password. */
export async function changePasswordAction(
	_prev: AuthFormState,
	formData: FormData,
): Promise<AuthFormState> {
	const parsed = changePasswordSchema.safeParse({
		password: formData.get("password"),
		confirm: formData.get("confirm"),
	});
	if (!parsed.success) {
		return { status: "error", message: firstIssue(parsed.error) };
	}
	try {
		const user = await getCurrentUser();
		requirePermission(user, "account.password_change");
		if (!user.authUserId) {
			return {
				status: "error",
				message: "Passwords can only be set on a real signed-in account.",
			};
		}
		const supabase = await createSupabaseServerClient();
		const { error } = await supabase.auth.updateUser({
			password: parsed.data.password,
		});
		if (error) {
			return {
				status: "error",
				message:
					error.code === "same_password"
						? "That's already your password — choose a new one."
						: error.code === "weak_password"
							? "That password is too easy to guess. Try a longer one."
							: "Couldn't save the password. Please sign in again and retry.",
			};
		}
		await audit({
			actorUserId: user.id,
			action: "user.password_changed",
			entityType: "User",
			entityId: user.id,
		});
		return { status: "sent", message: "Password saved." };
	} catch {
		return {
			status: "error",
			message: "Please sign in again, then set your password.",
		};
	}
}

// ─── Two-step verification (TOTP) ───────────────────────────────────────────
// docs/07 § 3.2. These run while the user may still owe a second factor, so
// they resolve the user with `allowPendingMfa`.

/** Start setting up an authenticator app: returns the QR code + secret. */
export async function startTotpEnrollmentAction(): Promise<TotpEnrollment> {
	const user = await getCurrentUser({ allowPendingMfa: true });
	requirePermission(user, "account.two_step");
	const supabase = await createSupabaseServerClient();

	// Clear half-finished setups so a fresh QR code can be made.
	const { data: factors } = await supabase.auth.mfa.listFactors();
	for (const f of factors?.all ?? []) {
		if (f.status === "unverified") {
			await supabase.auth.mfa.unenroll({ factorId: f.id });
		}
	}

	const { data, error } = await supabase.auth.mfa.enroll({
		factorType: "totp",
		friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`,
	});
	if (error || !data) {
		console.error("[auth] totp enroll failed", {
			status: error?.status,
			code: error?.code,
		});
		return {
			status: "error",
			message: "Couldn't start setup. Please try again in a minute.",
		};
	}
	return {
		status: "ready",
		factorId: data.id,
		qrCode: data.totp.qr_code,
		secret: data.totp.secret,
	};
}

/**
 * Check a 6-digit authenticator code — finishes setup for a new factor, or
 * upgrades this session to "verified" for an existing one.
 */
export async function verifyTotpAction(
	_prev: AuthFormState,
	formData: FormData,
): Promise<AuthFormState> {
	const user = await getCurrentUser({ allowPendingMfa: true });
	requirePermission(user, "account.two_step");
	const parsed = totpCodeSchema.safeParse({
		factorId: formData.get("factorId"),
		code: formData.get("code"),
		next: formData.get("next") ?? undefined,
	});
	if (!parsed.success) {
		return { status: "error", message: firstIssue(parsed.error) };
	}

	const supabase = await createSupabaseServerClient();
	const { data: before } = await supabase.auth.mfa.listFactors();
	const wasNew = !(before?.totp ?? []).some(
		(f) => f.id === parsed.data.factorId,
	);

	const { error } = await supabase.auth.mfa.challengeAndVerify({
		factorId: parsed.data.factorId,
		code: parsed.data.code,
	});
	if (error) {
		return {
			status: "error",
			message:
				error.status === 429
					? "Too many tries. Please wait a few minutes."
					: "That code didn't work. Check the time on your phone and try the newest code.",
		};
	}

	if (wasNew) {
		await audit({
			actorUserId: user.id,
			action: "user.mfa_enrolled",
			entityType: "User",
			entityId: user.id,
		});
	}
	redirect(safeNextPath(parsed.data.next));
}
