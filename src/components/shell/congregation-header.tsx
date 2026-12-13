"use client";

// Members app header (docs/07 § 49): a round Menu button on the left, and
// on the right one pill with the bell (things waiting on you) and your
// initials (your profile). The page itself carries the big title.

import { Bell } from "lucide-react";
import Link from "next/link";
import { CongregationMenu } from "./congregation-menu";
import type { ShellUser } from "./shell-header";

export function CongregationHeader({
	user,
	alertCount,
}: {
	user: ShellUser;
	alertCount: number;
}) {
	return (
		<header className="sticky top-0 z-30 bg-gradient-to-b from-background via-background/70 to-transparent">
			<div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)] sm:px-6 md:max-w-6xl md:px-8">
				<CongregationMenu user={user} />
				<div className="hc-glass flex items-center gap-1 rounded-full p-1">
					<Link
						href="/my/notifications"
						aria-label={
							alertCount > 0
								? `Notifications, ${alertCount} waiting`
								: "Notifications"
						}
						className="relative flex size-10 items-center justify-center rounded-full transition hover:bg-accent"
					>
						<Bell className="size-5" aria-hidden="true" />
						{alertCount > 0 ? (
							<span className="absolute top-1 right-1 flex min-w-4.5 items-center justify-center rounded-full bg-hc-coral px-1 font-bold text-[10px] text-white leading-4.5">
								{alertCount > 9 ? "9+" : alertCount}
							</span>
						) : null}
					</Link>
					<Link
						href="/my/profile"
						aria-label="My profile"
						className="flex size-10 items-center justify-center rounded-full bg-hc-teal font-bold font-heading text-sm text-white transition hover:brightness-110"
					>
						{user.initials}
					</Link>
				</div>
			</div>
		</header>
	);
}
