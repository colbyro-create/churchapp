"use client";

// Opens the phone's share sheet (docs/07 § 49–50: Invite page). On
// computers without a share sheet, copies the message and link instead and
// says so.

import { type ReactNode, useState } from "react";

export function ShareButton({
	text,
	url,
	title = "Heart City Church",
	className,
	children,
}: {
	text: string;
	url: string;
	title?: string;
	className: string;
	children: ReactNode;
}) {
	const [copied, setCopied] = useState(false);
	async function share() {
		try {
			if (navigator.share) {
				await navigator.share({ title, text, url });
				return;
			}
			await navigator.clipboard.writeText(`${text} ${url}`);
			setCopied(true);
			setTimeout(() => setCopied(false), 2500);
		} catch {
			// Closed the share sheet, or copying isn't allowed — nothing to do.
		}
	}
	return (
		<button type="button" onClick={share} className={className}>
			{children}
			<span aria-live="polite" className="sr-only">
				{copied ? "Link copied" : ""}
			</span>
			{copied ? (
				<span
					aria-hidden="true"
					className="absolute top-3 right-3 rounded-full bg-primary px-3 py-1 font-bold text-primary-foreground text-xs"
				>
					Link copied
				</span>
			) : null}
		</button>
	);
}
