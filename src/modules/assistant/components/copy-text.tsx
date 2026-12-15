"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Text with a Copy button (the connector address). */
export function CopyText({ value }: { value: string }) {
	const [copied, setCopied] = useState(false);
	return (
		<div className="flex flex-wrap items-center gap-2">
			<code className="min-w-0 flex-1 break-all rounded-xl border border-border bg-background px-3 py-2.5 text-sm">
				{value}
			</code>
			<Button
				type="button"
				variant="outline"
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(value);
						setCopied(true);
						setTimeout(() => setCopied(false), 2000);
					} catch {
						// Clipboard blocked: the text is there to select by hand.
					}
				}}
			>
				{copied ? "Copied" : "Copy"}
			</Button>
		</div>
	);
}
