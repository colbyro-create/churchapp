"use client";

// Guest "ask to join" (docs/07 § 55): type your details; a leader says yes.

import { CheckCircle2 } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { GuestFields } from "@/modules/guests/components/guest-fields";
import { type GuestJoinState, guestJoinGroupFormAction } from "../actions";

export function GuestJoinForm({ groupId }: { groupId: string }) {
	const [state, action, pending] = useActionState<GuestJoinState, FormData>(
		guestJoinGroupFormAction,
		{ attempt: 0 },
	);
	if (state.done) {
		return (
			<div
				role="status"
				className="flex items-start gap-3 rounded-2xl bg-hc-teal/15 p-4"
			>
				<CheckCircle2 className="size-6 shrink-0 text-hc-accent" aria-hidden />
				<div className="text-sm">
					<p className="font-bold font-heading text-lg">
						{state.done === "already"
							? "You've already asked"
							: "Request sent!"}
					</p>
					<p>
						A leader will look at your request and get in touch. Want to see
						your groups and events in one place? Make an account with the same
						email.
					</p>
				</div>
			</div>
		);
	}
	return (
		<form key={state.attempt} action={action} className="flex flex-col gap-4">
			<input type="hidden" name="groupId" value={groupId} />
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			<GuestFields values={state.values} />
			<p className="text-muted-foreground text-xs">
				A leader looks at each request before you&rsquo;re added.
			</p>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Sending…" : "Ask to join"}
			</Button>
		</form>
	);
}
