"use client";

// Write an email to a list (docs/07 § 67). "Send me a test" first, then
// Send. What's typed stays put if something goes wrong.
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
	areaCls,
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { type ComposeState, composeListEmailAction } from "../actions";
import { BODY_MAX, SUBJECT_MAX } from "../rules";

export function ComposeForm({
	listId,
	count,
	listName,
}: {
	listId: string;
	count: number;
	listName: string;
}) {
	const [state, action, pending] = useActionState<ComposeState, FormData>(
		composeListEmailAction,
		{ subject: "", body: "", n: 0 },
	);
	return (
		<form
			key={state.n}
			action={action}
			className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4"
		>
			<input type="hidden" name="listId" value={listId} />
			<label className="flex flex-col gap-1">
				<span className="font-medium text-sm">Subject</span>
				<input
					name="subject"
					required
					maxLength={SUBJECT_MAX}
					defaultValue={state.subject}
					className={fieldCls}
					placeholder="e.g. See you Sunday!"
				/>
			</label>
			<label className="flex flex-col gap-1">
				<span className="font-medium text-sm">Message</span>
				<textarea
					name="body"
					required
					maxLength={BODY_MAX}
					rows={12}
					defaultValue={state.body}
					className={areaCls}
					placeholder={"Hi {first_name},\n\n…"}
				/>
				<span className="text-muted-foreground text-xs">
					Plain text. {"{first_name}"} becomes their first name (both names when
					two people share an email). A "stop these emails" link is added at the
					bottom.
				</span>
			</label>
			<Msg msg={state.msg} />
			<Done msg={state.done} />
			<div className="flex flex-wrap gap-2">
				<Button
					type="submit"
					name="intent"
					value="test"
					variant="outline"
					disabled={pending}
				>
					Send me a test
				</Button>
				<Button
					type="submit"
					name="intent"
					value="send"
					disabled={pending}
					onClick={(e) => {
						if (
							!window.confirm(
								`Send this to ${count} ${count === 1 ? "address" : "addresses"} on “${listName}”? This can't be undone.`,
							)
						)
							e.preventDefault();
					}}
				>
					{pending ? "Working…" : `Send to ${count}`}
				</Button>
			</div>
		</form>
	);
}
