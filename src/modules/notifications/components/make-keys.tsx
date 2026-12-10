"use client";

// Admin: make the two notification keys to paste into Vercel
// (docs/07 § 43). Shown once on this screen; never saved by the app.

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { type KeysState, makeVapidKeysFormAction } from "../actions";

function CopyRow({
	label,
	name,
	value,
}: {
	label: string;
	name: string;
	value: string;
}) {
	const [copied, setCopied] = useState(false);
	return (
		<div className="flex flex-col gap-1">
			<span className="font-semibold text-sm">
				{label} — Key:{" "}
				<code className="rounded bg-foreground/10 px-1">{name}</code>
			</span>
			<div className="flex flex-wrap items-center gap-2">
				<code className="min-w-0 flex-1 break-all rounded-xl border border-border p-2 text-xs">
					{value}
				</code>
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={async () => {
						await navigator.clipboard.writeText(value);
						setCopied(true);
						setTimeout(() => setCopied(false), 2000);
					}}
				>
					{copied ? "Copied" : "Copy"}
				</Button>
			</div>
		</div>
	);
}

export function MakeKeys() {
	const [state, action, pending] = useActionState<KeysState, FormData>(
		makeVapidKeysFormAction,
		{},
	);
	return (
		<div className="flex flex-col gap-4">
			{state.keys ? (
				<>
					<CopyRow
						label="1"
						name="VAPID_PUBLIC_KEY"
						value={state.keys.publicKey}
					/>
					<CopyRow
						label="2 (secret)"
						name="VAPID_PRIVATE_KEY"
						value={state.keys.privateKey}
					/>
					<p className="text-muted-foreground text-sm">
						These keys are only shown now and aren't saved anywhere in the app.
						If you leave this page before adding them to Vercel, just make a new
						pair.
					</p>
				</>
			) : (
				<form action={action}>
					<Button type="submit" disabled={pending}>
						{pending ? "Making…" : "Make notification keys"}
					</Button>
				</form>
			)}
			{state.error ? (
				<p role="alert" className="text-destructive text-sm">
					{state.error}
				</p>
			) : null}
		</div>
	);
}
