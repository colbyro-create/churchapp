"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CONGREGATION_NAV, isCongregationTabActive } from "./nav-config";

/**
 * Congregation app tabs: Home, Giving, Media, Events, Serving (docs/07
 * § 36). A slim floating pill at the bottom; the active tab sits in a soft
 * Coral circle. Everything else lives in the header's Menu.
 */
export function CongregationNav() {
	const pathname = usePathname();
	return (
		<nav
			aria-label="Main"
			className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
		>
			<ul className="pointer-events-auto mx-auto flex max-w-sm items-center justify-between rounded-full border border-border bg-card/95 p-1.5 shadow-[0_10px_30px_-12px_rgb(11_46_54/0.35)] backdrop-blur">
				{CONGREGATION_NAV.map(({ href, label, icon: Icon }) => {
					const active = isCongregationTabActive(href, pathname);
					return (
						<li key={href} className="flex-1">
							<Link
								href={href}
								aria-current={active ? "page" : undefined}
								className={`flex flex-col items-center gap-0.5 rounded-full px-1 py-1.5 text-[10px] transition-colors ${
									active
										? "bg-hc-coral/12 font-bold text-foreground"
										: "font-medium text-muted-foreground hover:text-foreground"
								}`}
							>
								<Icon
									className={`size-5 ${active ? "text-hc-coral" : ""}`}
									strokeWidth={active ? 2.25 : 1.75}
									aria-hidden="true"
								/>
								<span>{label}</span>
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
