"use client";

// Copy the public request form's address (docs/07 § 52) to paste on the
// church website or send to someone.

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

export function CopyFormLink() {
	const [url, setUrl] = useState("/rent");
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		const u = new URL(window.location.href);
		if (u.hostname.startsWith("leaders.")) {
			u.hostname = `my.${u.hostname.slice("leaders.".length)}`;
		}
		setUrl(`${u.origin}/rent`);
	}, []);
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
			className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 font-mono text-xs hover:bg-accent"
		>
			{url}
			{copied ? (
				<Check className="size-3.5 text-hc-teal" aria-label="Copied" />
			) : (
				<Copy className="size-3.5" aria-hidden="true" />
			)}
		</button>
	);
}
