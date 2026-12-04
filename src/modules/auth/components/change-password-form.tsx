"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { changePasswordAction } from "../actions";
import type { AuthFormState } from "../schema";

const IDLE: AuthFormState = { status: "idle" };

export function ChangePasswordForm() {
	const [state, action, pending] = useActionState(changePasswordAction, IDLE);

	if (state.status === "sent") {
		return (
			<div role="status" className="flex flex-col gap-4 text-center">
				<h2 className="font-bold text-xl">Password saved</h2>
				<p className="text-muted-foreground text-sm">
					Next time, sign in with your email and this password on any device.
				</p>
				<Button asChild className="h-11 rounded-full font-semibold text-base">
					<Link href="/">Go to the app</Link>
				</Button>
			</div>
		);
	}

	return (
		<form action={action} className="flex flex-col gap-4" noValidate>
			<div className="flex flex-col gap-1 text-center">
				<h2 className="font-bold text-xl">Set your password</h2>
				<p className="text-muted-foreground text-sm">
					At least 8 characters. A short phrase is easy to remember.
				</p>
			</div>
			<div className="flex flex-col gap-1.5 text-sm">
				<label htmlFor="new-password" className="font-medium">
					New password
				</label>
				<Input
					id="new-password"
					name="password"
					type="password"
					autoComplete="new-password"
					required
					minLength={8}
					className="h-11 rounded-xl px-3.5"
				/>
			</div>
			<div className="flex flex-col gap-1.5 text-sm">
				<label htmlFor="confirm-password" className="font-medium">
					Type it again
				</label>
				<Input
					id="confirm-password"
					name="confirm"
					type="password"
					autoComplete="new-password"
					required
					className="h-11 rounded-xl px-3.5"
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
				{pending ? "Saving…" : "Save password"}
			</Button>
			<Button asChild variant="ghost">
				<Link href="/">Not now</Link>
			</Button>
		</form>
	);
}
