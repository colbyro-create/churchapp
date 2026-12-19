"use client";

// Members app "Invite a friend" button (docs/07 § 111): opens the invite
// card in a sheet over the page.

import { UserPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { InviteCard, type InviteCardProps } from "./invite-card";

export function InviteButton({
	label = "Invite a friend",
	className,
	...card
}: InviteCardProps & { label?: string; className?: string }) {
	const [open, setOpen] = useState(false);
	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [open]);
	return (
		<>
			<button
				type="button"
				onClick={() => setOpen(true)}
				className={
					className ??
					"inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-full border border-border bg-card px-5 font-semibold text-base text-foreground hover:bg-muted"
				}
			>
				<UserPlus className="size-5" aria-hidden="true" />
				{label}
			</button>
			{open ? (
				<div
					role="dialog"
					aria-modal="true"
					aria-label={label}
					className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center"
				>
					<button
						type="button"
						aria-label="Close"
						className="absolute inset-0 cursor-default"
						onClick={() => setOpen(false)}
					/>
					<div className="relative max-h-[92svh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-background p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-xl sm:rounded-3xl">
						<div className="mb-4 flex items-center justify-between gap-3">
							<h2 className="font-extrabold font-heading text-xl">{label}</h2>
							<button
								type="button"
								onClick={() => setOpen(false)}
								aria-label="Close"
								className="flex size-11 items-center justify-center rounded-full hover:bg-muted"
							>
								<X className="size-5" aria-hidden="true" />
							</button>
						</div>
						<InviteCard {...card} opens={null} />
					</div>
				</div>
			) : null}
		</>
	);
}
