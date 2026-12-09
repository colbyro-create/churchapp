"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { startTotpEnrollmentAction, verifyTotpAction } from "../actions";
import type { AuthFormState, TotpEnrollment } from "../schema";

const IDLE: AuthFormState = { status: "idle" };

function qrSrc(qr: string): string {
	return qr.startsWith("data:")
		? qr
		: `data:image/svg+xml;utf-8,${encodeURIComponent(qr)}`;
}

function CodeForm({
	factorId,
	next,
	submitLabel,
}: {
	factorId: string;
	next: string;
	submitLabel: string;
}) {
	const [state, action, pending] = useActionState(verifyTotpAction, IDLE);
	return (
		<form action={action} className="flex flex-col gap-3" noValidate>
			<input type="hidden" name="factorId" value={factorId} />
			<input type="hidden" name="next" value={next} />
			<label htmlFor="totp-code" className="font-medium text-sm">
				6-digit code
			</label>
			<Input
				id="totp-code"
				name="code"
				inputMode="numeric"
				autoComplete="one-time-code"
				pattern="[0-9 ]*"
				maxLength={7}
				required
				autoFocus
				className="h-12 text-center font-mono text-2xl tracking-[0.4em]"
			/>
			{state.status === "error" ? (
				<p role="alert" className="text-destructive text-sm">
					{state.message}
				</p>
			) : null}
			<Button
				type="submit"
				disabled={pending}
				className="h-11 rounded-full font-semibold text-base"
			>
				{pending ? "Checking…" : submitLabel}
			</Button>
		</form>
	);
}

export function VerifyTwoStep({
	factorId,
	next,
}: {
	factorId: string;
	next: string;
}) {
	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-col gap-1 text-center">
				<h2 className="font-bold text-xl">Enter your code</h2>
				<p className="text-muted-foreground text-sm">
					Open your authenticator app and type the 6-digit code for Heart City
					Church.
				</p>
			</div>
			<CodeForm factorId={factorId} next={next} submitLabel="Continue" />
		</div>
	);
}

export function EnrollTwoStep({
	required,
	next,
}: {
	required: boolean;
	next: string;
}) {
	const [enrollment, setEnrollment] = useState<TotpEnrollment>({
		status: "idle",
	});
	const [starting, startTransition] = useTransition();
	const [showSecret, setShowSecret] = useState(false);

	if (enrollment.status !== "ready") {
		return (
			<div className="flex flex-col gap-4 text-center">
				<h2 className="font-bold text-xl">Set up two-step verification</h2>
				<p className="text-muted-foreground text-sm">
					{required
						? "Because you can see the church's people data, your account needs a second step: a 6-digit code from an app on your phone."
						: "Add a 6-digit code from an app on your phone each time you sign in. It keeps your account safe even if someone learns your password."}
				</p>
				<p className="text-muted-foreground text-sm">
					You'll need an authenticator app — for example Google Authenticator,
					Microsoft Authenticator or 1Password.
				</p>
				{enrollment.status === "error" ? (
					<p role="alert" className="text-destructive text-sm">
						{enrollment.message}
					</p>
				) : null}
				<Button
					type="button"
					disabled={starting}
					onClick={() =>
						startTransition(async () => {
							setEnrollment(await startTotpEnrollmentAction());
						})
					}
					className="h-11 rounded-full font-semibold text-base"
				>
					{starting ? "Getting ready…" : "Start setup"}
				</Button>
				{required ? null : (
					<Link href="/" className="text-muted-foreground text-sm underline">
						Not now
					</Link>
				)}
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-col gap-1 text-center">
				<h2 className="font-bold text-xl">Scan this code</h2>
				<p className="text-muted-foreground text-sm">
					In your authenticator app, tap <strong>+</strong> and scan the code.
					On this same device? Tap “Can't scan?” and type the key in instead.
				</p>
			</div>
			{/* biome-ignore lint/performance/noImgElement: data: URL from Supabase */}
			<img
				src={qrSrc(enrollment.qrCode)}
				alt="QR code for your authenticator app"
				className="mx-auto size-48 rounded-xl bg-white p-2"
			/>
			<div className="text-center text-sm">
				{showSecret ? (
					<p className="break-all font-mono select-all">{enrollment.secret}</p>
				) : (
					<button
						type="button"
						onClick={() => setShowSecret(true)}
						className="text-primary underline"
					>
						Can't scan?
					</button>
				)}
			</div>
			<p className="text-center text-muted-foreground text-sm">
				Then type the 6-digit code the app shows.
			</p>
			<CodeForm
				factorId={enrollment.factorId}
				next={next}
				submitLabel="Turn on two-step"
			/>
		</div>
	);
}
