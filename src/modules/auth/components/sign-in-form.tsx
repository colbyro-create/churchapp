"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	requestPasswordResetAction,
	sendMagicLinkAction,
	signInWithPasswordAction,
	verifyEmailCodeAction,
} from "../actions";
import type { AuthFormState } from "../schema";

const IDLE: AuthFormState = { status: "idle" };

type Mode = "password" | "code" | "reset";

/**
 * Supabase's built-in email sender can't use our template, so its emails hold
 * only a link (no 6-digit code). Turn this on (NEXT_PUBLIC_EMAIL_CODES=on)
 * once our own sender (Resend) is connected and the templates show the code.
 */
const EMAIL_CODES = process.env.NEXT_PUBLIC_EMAIL_CODES === "on";

const inputClass = "h-11 rounded-xl px-3.5";

function ErrorNote({ message }: { message?: string }) {
	return (
		<p
			role="alert"
			className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-destructive text-sm"
		>
			{message}
		</p>
	);
}

function EmailField({ autoFocus }: { autoFocus?: boolean }) {
	return (
		<div className="flex flex-col gap-1.5 text-sm">
			<label htmlFor="signin-email" className="font-medium">
				Email
			</label>
			<Input
				id="signin-email"
				name="email"
				type="email"
				autoComplete="username"
				inputMode="email"
				autoCapitalize="none"
				required
				autoFocus={autoFocus}
				placeholder="you@example.com"
				className={inputClass}
			/>
		</div>
	);
}

export function SignInForm({ next }: { next?: string }) {
	const [mode, setMode] = useState<Mode>("password");
	const [pwState, pwAction, pwPending] = useActionState(
		signInWithPasswordAction,
		IDLE,
	);
	const [codeState, codeAction, codePending] = useActionState(
		sendMagicLinkAction,
		IDLE,
	);
	const [resetState, resetAction, resetPending] = useActionState(
		requestPasswordResetAction,
		IDLE,
	);

	if (mode === "code" && codeState.status === "sent" && codeState.email) {
		return <CodeStep email={codeState.email} next={next} />;
	}

	if (mode === "reset") {
		if (resetState.status === "sent") {
			return (
				<div role="status" className="flex flex-col gap-4 text-center">
					<h2 className="font-bold text-xl">Check your email</h2>
					<p className="text-muted-foreground text-sm">{resetState.message}</p>
					<Button
						type="button"
						variant="ghost"
						onClick={() => setMode("password")}
					>
						Back to sign in
					</Button>
				</div>
			);
		}
		return (
			<form action={resetAction} className="flex flex-col gap-4" noValidate>
				<div className="flex flex-col gap-1 text-center">
					<h2 className="font-bold text-xl">Reset your password</h2>
					<p className="text-muted-foreground text-sm">
						We&rsquo;ll email you a link to choose a new one.
					</p>
				</div>
				<EmailField autoFocus />
				{resetState.status === "error" ? (
					<ErrorNote message={resetState.message} />
				) : null}
				<Button
					type="submit"
					disabled={resetPending}
					className="h-11 rounded-full font-semibold text-base"
				>
					{resetPending ? "One moment…" : "Email me a reset link"}
				</Button>
				<Button
					type="button"
					variant="ghost"
					onClick={() => setMode("password")}
				>
					Back to sign in
				</Button>
			</form>
		);
	}

	if (mode === "code") {
		return (
			<form action={codeAction} className="flex flex-col gap-4" noValidate>
				<input type="hidden" name="next" value={next ?? ""} />
				<div className="flex flex-col gap-1 text-center">
					<h2 className="font-bold text-xl">
						{EMAIL_CODES
							? "Sign in with an email code"
							: "Sign in with an email link"}
					</h2>
					<p className="text-muted-foreground text-sm">
						{EMAIL_CODES
							? "We\u2019ll email you a one-time code. No password needed."
							: "We\u2019ll email you a sign-in link. Open it on this same device, in this same browser."}
					</p>
				</div>
				<EmailField autoFocus />
				{codeState.status === "error" ? (
					<ErrorNote message={codeState.message} />
				) : null}
				<Button
					type="submit"
					disabled={codePending}
					className="h-11 rounded-full font-semibold text-base"
				>
					{codePending
						? "One moment…"
						: EMAIL_CODES
							? "Email me a code"
							: "Email me a link"}
				</Button>
				<Button
					type="button"
					variant="ghost"
					onClick={() => setMode("password")}
				>
					Sign in with a password instead
				</Button>
			</form>
		);
	}

	return (
		<form action={pwAction} className="flex flex-col gap-4" noValidate>
			<input type="hidden" name="next" value={next ?? ""} />
			<EmailField />
			<div className="flex flex-col gap-1.5 text-sm">
				<div className="flex items-baseline justify-between">
					<label htmlFor="signin-password" className="font-medium">
						Password
					</label>
					<button
						type="button"
						onClick={() => setMode("reset")}
						className="text-primary text-xs underline-offset-4 hover:underline"
					>
						Forgot password?
					</button>
				</div>
				<Input
					id="signin-password"
					name="password"
					type="password"
					autoComplete="current-password"
					required
					className={inputClass}
				/>
			</div>
			{pwState.status === "error" ? (
				<ErrorNote message={pwState.message} />
			) : null}
			<Button
				type="submit"
				disabled={pwPending}
				className="h-11 rounded-full font-semibold text-base"
			>
				{pwPending ? "Signing in…" : "Sign in"}
			</Button>
			<div className="flex items-center gap-3 text-muted-foreground text-xs">
				<span className="h-px flex-1 bg-border" />
				or
				<span className="h-px flex-1 bg-border" />
			</div>
			<Button
				type="button"
				variant="outline"
				onClick={() => setMode("code")}
				className="h-11 rounded-full"
			>
				{EMAIL_CODES ? "Email me a sign-in code" : "Email me a sign-in link"}
			</Button>
		</form>
	);
}

/**
 * After the email is sent: type the code from it (works on any device), or
 * tap the link in the email (works when opened in this same browser).
 */
function CodeStep({ email, next }: { email: string; next?: string }) {
	const [state, action, pending] = useActionState(verifyEmailCodeAction, IDLE);
	if (!EMAIL_CODES) {
		return (
			<div className="flex flex-col gap-5">
				<div className="flex flex-col gap-1.5 text-center">
					<h2 className="font-bold text-xl">Check your email</h2>
					<p className="text-muted-foreground text-sm">
						We sent a sign-in link to{" "}
						<span className="font-medium text-foreground">{email}</span>. It can
						take a minute — check spam too.
					</p>
					<p className="text-muted-foreground text-sm">
						Open the link on this same device, in this same browser. If you use
						the app from your home screen, a password is easier: sign in once,
						then set one from your account menu.
					</p>
				</div>
				<Button
					type="button"
					variant="ghost"
					onClick={() => window.location.reload()}
				>
					Use a different email
				</Button>
			</div>
		);
	}
	return (
		<div className="flex flex-col gap-5">
			<div className="flex flex-col gap-1.5 text-center">
				<h2 className="font-bold text-xl">Check your email</h2>
				<p className="text-muted-foreground text-sm">
					We sent a sign-in code to{" "}
					<span className="font-medium text-foreground">{email}</span>. It can
					take a minute — check spam too.
				</p>
			</div>
			<form action={action} className="flex flex-col gap-4" noValidate>
				<input type="hidden" name="email" value={email} />
				<input type="hidden" name="next" value={next ?? ""} />
				<div className="flex flex-col gap-1.5 text-sm">
					<label htmlFor="signin-code" className="font-medium">
						Code from the email
					</label>
					<Input
						id="signin-code"
						name="code"
						inputMode="numeric"
						autoComplete="one-time-code"
						pattern="[0-9]*"
						maxLength={12}
						autoFocus
						placeholder="123456"
						className="h-12 rounded-xl px-3.5 text-center font-semibold text-xl tracking-[0.4em]"
					/>
				</div>
				{state.status === "error" ? (
					<p
						role="alert"
						className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-destructive text-sm"
					>
						{state.message}
					</p>
				) : null}
				<Button
					type="submit"
					disabled={pending}
					className="h-11 rounded-full font-semibold text-base"
				>
					{pending ? "Checking…" : "Sign in"}
				</Button>
			</form>
			<p className="text-center text-muted-foreground text-xs">
				Or tap the button in the email on this device.
			</p>
			<Button
				type="button"
				variant="ghost"
				onClick={() => window.location.reload()}
			>
				Use a different email
			</Button>
		</div>
	);
}
