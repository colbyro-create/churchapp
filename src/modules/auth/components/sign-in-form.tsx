"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	sendMagicLinkAction,
	signInWithPasswordAction,
	verifyEmailCodeAction,
} from "../actions";
import type { AuthFormState } from "../schema";

const IDLE: AuthFormState = { status: "idle" };

type Mode = "link" | "password";

export function SignInForm({ next }: { next?: string }) {
	const [mode, setMode] = useState<Mode>("link");
	const [linkState, linkAction, linkPending] = useActionState(
		sendMagicLinkAction,
		IDLE,
	);
	const [pwState, pwAction, pwPending] = useActionState(
		signInWithPasswordAction,
		IDLE,
	);

	const state = mode === "link" ? linkState : pwState;
	const pending = mode === "link" ? linkPending : pwPending;

	if (mode === "link" && linkState.status === "sent" && linkState.email) {
		return <CodeStep email={linkState.email} next={next} />;
	}

	return (
		<div className="flex flex-col gap-5">
			<div
				role="tablist"
				aria-label="Sign-in method"
				className="grid grid-cols-2 rounded-full bg-muted p-1 text-sm"
			>
				{(
					[
						["link", "Email me a link"],
						["password", "Password"],
					] as const
				).map(([value, label]) => (
					<button
						key={value}
						type="button"
						role="tab"
						aria-selected={mode === value}
						onClick={() => setMode(value)}
						className={`rounded-full px-3 py-2 font-medium transition-colors ${
							mode === value
								? "bg-primary text-primary-foreground shadow-sm"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						{label}
					</button>
				))}
			</div>

			<form
				action={mode === "link" ? linkAction : pwAction}
				className="flex flex-col gap-4"
				noValidate
			>
				<input type="hidden" name="next" value={next ?? ""} />
				<div className="flex flex-col gap-1.5 text-sm">
					<label htmlFor="signin-email" className="font-medium">
						Email
					</label>
					<Input
						id="signin-email"
						name="email"
						type="email"
						autoComplete="email"
						inputMode="email"
						required
						placeholder="you@example.com"
						className="h-11 rounded-xl px-3.5"
					/>
				</div>
				{mode === "password" ? (
					<div className="flex flex-col gap-1.5 text-sm">
						<label htmlFor="signin-password" className="font-medium">
							Password
						</label>
						<Input
							id="signin-password"
							name="password"
							type="password"
							autoComplete="current-password"
							required
							className="h-11 rounded-xl px-3.5"
						/>
					</div>
				) : null}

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
					{pending
						? "One moment…"
						: mode === "link"
							? "Send me a sign-in link"
							: "Sign in"}
				</Button>
				<p className="text-center text-muted-foreground text-xs">
					{mode === "link"
						? "No password needed — we'll email you a secure link."
						: "Forgot it? Switch to “Email me a link” to get in."}
				</p>
			</form>
		</div>
	);
}

/**
 * After the email is sent: type the code from it (works on any device), or
 * tap the link in the email (works when opened in this same browser).
 */
function CodeStep({ email, next }: { email: string; next?: string }) {
	const [state, action, pending] = useActionState(verifyEmailCodeAction, IDLE);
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
