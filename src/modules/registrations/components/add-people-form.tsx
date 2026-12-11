"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { addRegistrantsFormAction, type RegFormState } from "../actions";

/** Leaders: tick people from a search and add them (skips the sign-up window). */
export function AddPeopleForm(p: {
	registrationId: string;
	people: { id: string; name: string }[];
	hasCapacity: boolean;
	/** Selection types to pick from (empty = none). */
	selections?: { id: string; name: string; leadersOnly: boolean }[];
}) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		addRegistrantsFormAction,
		{ attempt: 0 },
	);
	return (
		<form key={state.attempt} action={action} className="flex flex-col gap-3">
			<input type="hidden" name="registrationId" value={p.registrationId} />
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : state.attempt > 0 ? (
				<p role="status" className="rounded-xl bg-hc-teal/15 p-3 text-sm">
					Added.
				</p>
			) : null}
			<ul className="flex flex-col gap-1">
				{p.people.map((m) => (
					<li key={m.id}>
						<label className="flex min-h-10 items-center gap-3 rounded-xl px-2 text-sm hover:bg-muted">
							<input
								type="checkbox"
								name="personIds"
								value={m.id}
								className="size-5 accent-[var(--color-hc-teal)]"
							/>
							{m.name}
						</label>
					</li>
				))}
			</ul>
			{p.selections?.length ? (
				<label className="flex flex-col gap-1 text-sm">
					<span className="font-medium">Selection</span>
					<select
						name="selectionTypeId"
						defaultValue={p.selections[0].id}
						className="h-10 rounded-xl border border-input bg-transparent px-3 text-sm"
					>
						{p.selections.map((t) => (
							<option key={t.id} value={t.id}>
								{t.name}
								{t.leadersOnly ? " (leaders only)" : ""}
							</option>
						))}
					</select>
				</label>
			) : null}
			{p.hasCapacity ? (
				<label className="flex items-center gap-2 text-sm">
					<input
						type="checkbox"
						name="force"
						className="size-4 accent-[var(--color-hc-teal)]"
					/>
					Add even if it's full (skip the waitlist)
				</label>
			) : null}
			<p className="text-muted-foreground text-xs">
				Everyone ticked is added together, and questions are skipped.
			</p>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Adding…" : "Add"}
			</Button>
		</form>
	);
}
