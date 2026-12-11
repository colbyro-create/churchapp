"use client";

// "Invite" pill on the members Home (docs/07 § 49): opens the phone's share
// sheet with the church's website and Sunday time; on computers without a
// share sheet, copies the message instead.

import { UserPlus } from "lucide-react";
import { useState } from "react";

export function InviteButton({
	text,
	url,
	className,
}: {
	text: string;
	url: string;
	className: string;
}) {
	const [copied, setCopied] = useState(false);
	async function invite() {
		const data = { title: "Heart City Church", text, url };
		try {
			if (navigator.share) {
				await navigator.share(data);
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
		<button type="button" onClick={invite} className={className}>
			<UserPlus className="size-5" aria-hidden="true" />
			<span aria-live="polite">{copied ? "Link copied" : "Invite"}</span>
		</button>
	);
}
