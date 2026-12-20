"use client";

// Guest RSVP for a shared group event (docs/07 § 112): your details, then
// Yes / Maybe / No (and how many you're bringing).

import { CheckCircle2 } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { GuestFields } from "@/modules/guests/components/guest-fields";
import { type GuestRsvpState, guestRsvpFormAction } from "../event-actions";

const ANSWERS = [
	{ value: "yes", label: "Yes, I'm coming" },
	{ value: "maybe", label: "Maybe" },
	{ value: "no", label: "Can't make it" },
] as const;

const pill =
	"flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-border px-4 font-semibold text-sm has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/15 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50";

export function GuestRsvpForm({
	eventId,
	allowGuests,
}: {
	eventId: string;
	allowGuests: boolean;
}) {
	const [state, action, pending] = useActionState<GuestRsvpState, FormData>(
		guestRsvpFormAction,
		{ attempt: 0 },
	);
	if (state.done) {
		const coming = state.done !== "no";
		return (
			<div
				role="status"
				className="flex items-start gap-3 rounded-2xl bg-hc-teal/15 p-4"
			>
				<CheckCircle2 className="size-6 shrink-0 text-hc-accent" aria-hidden />
				<div className="flex flex-col gap-1 text-sm">
					<p className="font-bold font-heading text-lg">
						{state.done === "yes"
							? "See you there!"
							: state.done === "maybe"
								? "Thanks — hope you can make it!"
								: "Thanks for letting us know"}
					</p>
					{/* The place only after they answer (it may be a home). */}
					{coming && state.location ? (
						<p>
							<span className="font-semibold">Where:</span> {state.location}
						</p>
					) : null}
					<p>
						Want your groups and events in one place? Make an account with the
						same email.
					</p>
				</div>
			</div>
		);
	}
	const v = state.values ?? {};
	return (
		<form key={state.attempt} action={action} className="flex flex-col gap-4">
			<input type="hidden" name="eventId" value={eventId} />
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-2 font-semibold text-sm">Are you coming?</legend>
				<div className="grid gap-2 sm:grid-cols-3">
					{ANSWERS.map((a) => (
						<label key={a.value} className={pill}>
							<input
								type="radio"
								name="response"
								value={a.value}
								defaultChecked={(v.response ?? "yes") === a.value}
								className="sr-only"
							/>
							{a.label}
						</label>
					))}
				</div>
			</fieldset>
			{allowGuests ? (
				<label className="flex flex-col gap-1.5 font-medium text-sm">
					People coming with you
					<select
						name="guests"
						defaultValue={v.guests ?? "0"}
						className="h-11 w-32 rounded-xl border border-input bg-card px-3 text-base"
					>
						{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
							<option key={n} value={n}>
								{n}
							</option>
						))}
					</select>
				</label>
			) : null}
			<GuestFields values={v} />
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Sending…" : "Send my answer"}
			</Button>
		</form>
	);
}
