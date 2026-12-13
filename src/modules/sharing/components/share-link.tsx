"use client";

import { Check, Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Share sheet on phones/iPad; copy the link everywhere else. */
export function ShareLink({
	url,
	title,
	label = "Share",
}: {
	url: string;
	title: string;
	label?: string;
}) {
	const [copied, setCopied] = useState(false);
	async function onClick() {
		if (typeof navigator.share === "function") {
			try {
				await navigator.share({ title, url });
				return;
			} catch {
				// Cancelled or blocked: fall back to copying.
			}
		}
		try {
			await navigator.clipboard.writeText(url);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch {
			window.prompt("Copy this link:", url);
		}
	}
	return (
		<Button type="button" variant="outline" onClick={onClick}>
			{copied ? (
				<Check className="size-4" aria-hidden="true" />
			) : (
				<Share2 className="size-4" aria-hidden="true" />
			)}
			{copied ? "Link copied" : label}
		</Button>
	);
}

/** Read-only link with a Copy button (feeds, page links). */
export function CopyField({ value, label }: { value: string; label: string }) {
	const [copied, setCopied] = useState(false);
	return (
		<div className="flex gap-2">
			<input
				readOnly
				value={value}
				aria-label={label}
				onFocus={(e) => e.currentTarget.select()}
				className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-transparent px-3 font-mono text-xs"
			/>
			<Button
				type="button"
				variant="outline"
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(value);
						setCopied(true);
						setTimeout(() => setCopied(false), 2000);
					} catch {
						window.prompt("Copy this:", value);
					}
				}}
			>
				{copied ? "Copied" : "Copy"}
			</Button>
		</div>
	);
}
