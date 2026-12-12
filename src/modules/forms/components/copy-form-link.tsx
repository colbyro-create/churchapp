"use client";

// Copy a form's public address (docs/07 § 64). On the leaders. address the
// link points at my. so people outside the staff open it there.

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

export function CopyFormLink({ formId }: { formId: string }) {
	const path = `/forms/${formId}`;
	const [url, setUrl] = useState(path);
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		const u = new URL(window.location.href);
		if (u.hostname.startsWith("leaders.")) {
			u.hostname = `my.${u.hostname.slice("leaders.".length)}`;
		}
		setUrl(`${u.origin}${path}`);
	}, [path]);
	return (
		<button
			type="button"
			onClick={async () => {
				try {
					await navigator.clipboard.writeText(url);
					setCopied(true);
					setTimeout(() => setCopied(false), 2000);
				} catch {
					// Copying isn't allowed here.
				}
			}}
			className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border px-3 py-1 font-mono text-xs hover:bg-accent"
		>
			<span className="truncate">{url}</span>
			{copied ? (
				<Check className="size-3.5 shrink-0 text-hc-teal" aria-label="Copied" />
			) : (
				<Copy className="size-3.5 shrink-0" aria-hidden="true" />
			)}
		</button>
	);
}
