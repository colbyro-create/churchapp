"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createInviteFormAction, type InviteFormState } from "../actions";

const IDLE: InviteFormState = { status: "idle" };

const selectClass =
	"h-11 rounded-md border border-input bg-transparent px-2 text-base shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function inviteMessage(origin: string, email: string): string {
	return [
		"You're invited to the Heart City Church app.",
		`1. Open ${origin}/sign-in`,
		`2. Tap "Email me a sign-in code" and enter ${email}`,
		"3. Type the code from the email",
		"4. Then set a password from your initials menu (top right).",
	].join("\n");
}

export function CopyMessage({
	text,
	heading = "Invite saved. Send them this message:",
}: {
	text: string;
	heading?: string;
}) {
	const [copied, setCopied] = useState(false);
	return (
		<div className="flex flex-col gap-2 rounded-xl border border-primary/40 bg-primary/10 p-3 text-sm">
			<p className="font-medium">{heading}</p>
			<pre className="whitespace-pre-wrap font-sans text-muted-foreground">
				{text}
			</pre>
			<div>
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={async () => {
						try {
							await navigator.clipboard.writeText(text);
							setCopied(true);
						} catch {
							setCopied(false);
						}
					}}
				>
					{copied ? "Copied" : "Copy message"}
				</Button>
			</div>
		</div>
	);
}

export function InviteForm({ origin }: { origin: string }) {
	const [state, action, pending] = useActionState(createInviteFormAction, IDLE);

	return (
		<div className="flex flex-col gap-3">
			<form action={action} className="flex flex-wrap items-end gap-2">
				<div className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
					<label htmlFor="invite-email">Email</label>
					<Input
						id="invite-email"
						name="email"
						type="email"
						required
						autoComplete="off"
						placeholder="name@example.com"
					/>
				</div>
				<label className="flex flex-col gap-1 text-sm">
					<span>Role</span>
					<select name="role" defaultValue="leader" className={selectClass}>
						<option value="staff">Staff</option>
						<option value="leader">Leader</option>
						<option value="volunteer">Volunteer</option>
						<option value="admin">Admin</option>
					</select>
				</label>
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : "Invite"}
				</Button>
			</form>
			{state.status === "error" ? (
				<p role="alert" className="text-destructive text-sm">
					{state.message}
				</p>
			) : null}
			{state.status === "ok" && state.email ? (
				<CopyMessage text={inviteMessage(origin, state.email)} />
			) : null}
		</div>
	);
}
