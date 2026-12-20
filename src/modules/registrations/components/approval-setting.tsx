"use client";

// The Leader approval switch (docs/07 § 114).

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { setRequiresApprovalFormAction } from "../actions";
import type { RegFormState } from "../form-helpers";
import { Status } from "./money-forms";

export function ApprovalSettingForm({ id, on }: { id: string; on: boolean }) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		setRequiresApprovalFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-3">
			<input type="hidden" name="id" value={id} />
			<Status state={state} saved="Saved." />
			<label className="flex items-start gap-3 rounded-2xl border border-border bg-background p-4">
				<input
					type="checkbox"
					name="on"
					defaultChecked={on}
					className="mt-0.5 size-6 accent-[var(--color-hc-teal)]"
				/>
				<span>
					<span className="font-semibold">
						A leader approves each registration
					</span>
					<span className="block text-muted-foreground text-sm">
						Good for trips, leadership roles or anything with an application.
					</span>
				</span>
			</label>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : "Save"}
			</Button>
		</form>
	);
}
