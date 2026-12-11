"use client";

// Guest sign-up (docs/07 § 55): type your details, answer the questions.

import { CheckCircle2, Hourglass } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { GuestFields } from "@/modules/guests/components/guest-fields";
import { type GuestSignupState, guestSignUpFormAction } from "../actions";
import type { Question } from "../rules";
import { Answer } from "./signup-form";

export function GuestSignupForm(p: {
	registrationId: string;
	questions: Question[];
	full: boolean;
}) {
	const [state, action, pending] = useActionState<GuestSignupState, FormData>(
		guestSignUpFormAction,
		{ attempt: 0 },
	);
	if (state.done) {
		const waiting = state.done.waitlisted.length > 0;
		return (
			<div
				role="status"
				className={`flex items-start gap-3 rounded-2xl p-4 ${waiting ? "bg-hc-sun/30" : "bg-hc-teal/15"}`}
			>
				{waiting ? (
					<Hourglass className="size-6 shrink-0" aria-hidden />
				) : (
					<CheckCircle2
						className="size-6 shrink-0 text-hc-accent"
						aria-hidden
					/>
				)}
				<div className="text-sm">
					<p className="font-bold font-heading text-lg">
						{waiting ? "You're on the waitlist" : "You're signed up!"}
					</p>
					<p>
						{waiting ? "We'll email you if a spot opens up." : "See you there."}
						{state.done.email ? (
							<> We sent the details to {state.done.email}.</>
						) : null}
					</p>
				</div>
			</div>
		);
	}
	const v = state.values ?? {};
	return (
		<form key={state.attempt} action={action} className="flex flex-col gap-4">
			<input type="hidden" name="registrationId" value={p.registrationId} />
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			<GuestFields values={v} />
			{p.questions.length ? (
				<div className="flex flex-col gap-3 rounded-2xl bg-muted/50 p-3">
					{p.questions.map((q) => (
						<Answer
							key={q.id}
							q={q}
							personId="guest"
							value={v[`a:guest:${q.id}`] ?? ""}
						/>
					))}
				</div>
			) : null}
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Signing up…" : p.full ? "Join the waitlist" : "Sign up"}
			</Button>
		</form>
	);
}
