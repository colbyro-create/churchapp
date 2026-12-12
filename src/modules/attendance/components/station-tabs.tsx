"use client";
// Check in · Pick up · Rooms — big tabs for the station (docs/07 § 69).

import Link from "next/link";
import { usePathname } from "next/navigation";

export function StationTabs({ eventId }: { eventId: string }) {
	const path = usePathname();
	const base = `/station/${eventId}`;
	const tabs = [
		{ href: base, label: "Check in" },
		{ href: `${base}/pickup`, label: "Pick up" },
		{ href: `${base}/rooms`, label: "Rooms" },
	];
	const active = (href: string) =>
		href === base
			? path === base ||
				path.startsWith(`${base}/family`) ||
				path.startsWith(`${base}/new-family`) ||
				path.startsWith(`${base}/tags`)
			: path.startsWith(href);
	return (
		<nav aria-label="Station" className="grid grid-cols-3 gap-2">
			{tabs.map((t) => (
				<Link
					key={t.href}
					href={t.href}
					aria-current={active(t.href) ? "page" : undefined}
					className={`rounded-xl px-3 py-3 text-center font-semibold ${
						active(t.href)
							? "bg-primary text-primary-foreground"
							: "bg-muted/60 hover:bg-muted"
					}`}
				>
					{t.label}
				</Link>
			))}
		</nav>
	);
}
