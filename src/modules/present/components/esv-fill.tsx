"use client";
// "Get the ESV words" (docs/07 § 127): fills a textarea from the ESV API.
import { BookOpen } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { lookUpEsvAction } from "../live-actions";

export function EsvFill({
	reference,
	target,
	onText,
}: {
	reference: string;
	/** id of a textarea to fill (server forms). */
	target?: string;
	onText?: (text: string, reference: string) => void;
}) {
	const [pending, start] = useTransition();
	const [msg, setMsg] = useState<string | null>(null);
	return (
		<div className="flex flex-wrap items-center gap-2">
			<Button
				type="button"
				variant="outline"
				disabled={pending || !reference.trim()}
				onClick={() =>
					start(async () => {
						setMsg(null);
						const r = await lookUpEsvAction(reference);
						if (!r.ok) {
							setMsg(r.error.issues?.[0]?.message ?? r.error.message);
							return;
						}
						if (onText) onText(r.data.text, r.data.reference);
						if (target) {
							const el = document.getElementById(target);
							if (el instanceof HTMLTextAreaElement) {
								el.value = r.data.text;
								el.dispatchEvent(new Event("input", { bubbles: true }));
							}
						}
						setMsg(`Filled in ${r.data.reference} (ESV). Check it, then save.`);
					})
				}
			>
				<BookOpen className="size-4" aria-hidden="true" />
				{pending ? "Getting the words…" : "Get the ESV words"}
			</Button>
			{msg ? (
				<span className="text-muted-foreground text-sm">{msg}</span>
			) : null}
		</div>
	);
}
