// "Log in" or "Continue as guest" (docs/07 § 55). Logging in brings people
// back to the members-app page, where their details are filled in for them.

import { LogIn, UserRound } from "lucide-react";
import Link from "next/link";

export function GuestChoice({
	loginNext,
	guestHref,
	loginText,
	guestText,
}: {
	/** Members-app path to land on after signing in. */
	loginNext: string;
	guestHref: string;
	loginText: string;
	guestText: string;
}) {
	const tile =
		"flex flex-1 items-center gap-3 rounded-2xl border p-4 transition hover:-translate-y-0.5";
	return (
		<div className="flex flex-col gap-3 sm:flex-row">
			<Link
				href={`/sign-in?next=${encodeURIComponent(loginNext)}`}
				className={`${tile} border-transparent bg-hc-teal-dark text-white`}
			>
				<LogIn className="size-6 shrink-0" aria-hidden />
				<span>
					<span className="block font-bold font-heading">Log in</span>
					<span className="block text-sm opacity-90">{loginText}</span>
				</span>
			</Link>
			<Link href={guestHref} className={`${tile} border-border bg-card`}>
				<UserRound className="size-6 shrink-0 text-hc-accent" aria-hidden />
				<span>
					<span className="block font-bold font-heading">
						Continue as guest
					</span>
					<span className="block text-muted-foreground text-sm">
						{guestText}
					</span>
				</span>
			</Link>
		</div>
	);
}
