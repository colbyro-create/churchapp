"use client";

// Share a prayer request with the group (docs/07 § 115).

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
	type PollFormState,
	sharePrayerFormAction,
} from "../chat-extras-actions";
import { MAX_PRAYER_LENGTH } from "../chat-rules";

export function PrayerShareForm({ groupId }: { groupId: string }) {
	const [state, action, pending] = useActionState<PollFormState, FormData>(
		sharePrayerFormAction,
		{ attempt: 0 },
	);
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		if (state.sent) form.current?.reset();
	}, [state.sent]);
	return (
		<form ref={form} action={action} className="flex flex-col gap-2">
			<input type="hidden" name="groupId" value={groupId} />
			<label htmlFor="prayer-body" className="font-semibold">
				Share a prayer request
			</label>
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-2 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			{state.sent ? (
				<p role="status" className="text-sm">
					Shared — the group will be praying. 🙏
				</p>
			) : null}
			<textarea
				id="prayer-body"
				name="body"
				required
				rows={3}
				maxLength={MAX_PRAYER_LENGTH}
				placeholder="What can we pray about?"
				className="min-h-20 rounded-2xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
			/>
			<div>
				<Button type="submit" disabled={pending}>
					{pending ? "Sharing…" : "Share with the group"}
				</Button>
			</div>
		</form>
	);
}
