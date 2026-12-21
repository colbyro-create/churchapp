// Shown where something needs a church record and the account has none yet
// (docs/07 § 118): one tap to "Set up your profile", then back here.

import { UserRound } from "lucide-react";
import Link from "next/link";

export function NoRecordNotice({
	back,
	children = "Set up your profile first, then come right back.",
}: {
	/** Where to return after setting it up. */
	back: string;
	children?: React.ReactNode;
}) {
	return (
		<section className="hc-card flex flex-col gap-3 p-5">
			<p className="text-base">{children}</p>
			<Link
				href={`/my/start?back=${encodeURIComponent(back)}`}
				className="inline-flex h-12 w-fit items-center gap-2 rounded-full bg-hc-teal-dark px-5 font-semibold text-white dark:bg-hc-teal dark:text-hc-deep"
			>
				<UserRound className="size-5" aria-hidden="true" />
				Set up your profile
			</Link>
		</section>
	);
}
