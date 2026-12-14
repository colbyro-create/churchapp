"use client";

// Group chat client bits (docs/07 § 42): the message box, and a quiet
// refresh every 15 seconds while the page is open, so new messages show
// up without reloading.

import { SendHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { type ChatFormState, postMessageFormAction } from "../chat-actions";
import { MAX_MESSAGE_LENGTH } from "../chat-rules";

export function ChatComposer({
	groupId,
	scrollOnSend = true,
}: {
	groupId: string;
	/** The chat page jumps to the newest message; the group page stays put. */
	scrollOnSend?: boolean;
}) {
	const [state, action, pending] = useActionState<ChatFormState, FormData>(
		postMessageFormAction,
		{ attempt: 0 },
	);
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		if (state.sent) {
			form.current?.reset();
			if (scrollOnSend) window.scrollTo({ top: document.body.scrollHeight });
		}
	}, [state.sent, scrollOnSend]);
	return (
		<form ref={form} action={action} className="flex flex-col gap-2">
			<input type="hidden" name="groupId" value={groupId} />
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-2 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			<div className="flex items-end gap-2">
				<label htmlFor="chat-body" className="sr-only">
					Message
				</label>
				<textarea
					id="chat-body"
					name="body"
					required
					rows={2}
					maxLength={MAX_MESSAGE_LENGTH}
					placeholder="Write a message…"
					className="min-h-12 flex-1 resize-y rounded-2xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
					onKeyDown={(e) => {
						if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
							e.currentTarget.form?.requestSubmit();
						}
					}}
				/>
				<Button type="submit" disabled={pending} aria-label="Send">
					<SendHorizontal className="size-4" aria-hidden />
					<span className="hidden sm:inline">Send</span>
				</Button>
			</div>
		</form>
	);
}

/** Refresh the page every 15 s while it's visible (not while typing). */
export function ChatAutoRefresh() {
	const router = useRouter();
	useEffect(() => {
		const tick = () => {
			const typing =
				document.activeElement instanceof HTMLTextAreaElement &&
				document.activeElement.value.trim() !== "";
			if (document.visibilityState === "visible" && !typing) router.refresh();
		};
		const id = window.setInterval(tick, 15000);
		document.addEventListener("visibilitychange", tick);
		return () => {
			window.clearInterval(id);
			document.removeEventListener("visibilitychange", tick);
		};
	}, [router]);
	return null;
}
