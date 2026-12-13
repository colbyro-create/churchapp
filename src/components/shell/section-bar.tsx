"use client";

// The section switcher in the leader app's top bar (docs/07 § 77): one big
// button per area (Calendar, People, Services, …) the person may open.
// Replaces Browse in the bottom bar. Swipes sideways when it doesn't fit.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { activeSection, SECTIONS } from "./nav-config";

export function SectionBar({
	allowed,
	className = "",
}: {
	allowed: string[];
	className?: string;
}) {
	const pathname = usePathname();
	const on = activeSection(pathname);
	const items = SECTIONS.filter((s) => allowed.includes(s.key));
	if (items.length === 0) return null;
	return (
		<nav aria-label="Sections" className={`min-w-0 ${className}`}>
			<ul className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
				{items.map(({ key, label, href, icon: Icon }) => {
					const active = on === key;
					return (
						<li key={key} className="shrink-0">
							<Link
								href={href}
								aria-current={active ? "page" : undefined}
								className={`inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 font-semibold text-base transition ${
									active
										? "bg-hc-teal-dark text-white shadow-sm dark:bg-hc-teal dark:text-hc-deep"
										: "border border-border bg-card text-foreground hover:bg-muted"
								}`}
							>
								<Icon className="size-5" aria-hidden="true" />
								{label}
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
