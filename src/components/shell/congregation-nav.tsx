"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HcMark } from "@/components/brand/hc-mark";
import { CONGREGATION_NAV, isCongregationTabActive } from "./nav-config";

/**
 * Congregation app tabs: Home, Groups, Serving, Giving (docs/07 § 49–50).
 * A floating frosted-glass bar (`.hc-glass`); Home wears the HC mark
 * instead of a house, and the active tab sits in a lighter glass capsule.
 * Each tab has its own shape (Dec 13 2026): people for Groups, a checked
 * calendar for Serving, a heart for Giving (fills softly when active).
 * Everything else lives in the header's Menu.
 */
export function CongregationNav() {
	const pathname = usePathname();
	return (
		<nav
			aria-label="Main"
			className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
		>
			<ul className="hc-glass pointer-events-auto mx-auto flex max-w-md items-center justify-between rounded-full p-1.5">
				{CONGREGATION_NAV.map(({ href, label, icon: Icon }) => {
					const active = isCongregationTabActive(href, pathname);
					return (
						<li key={href} className="flex-1">
							<Link
								href={href}
								aria-current={active ? "page" : undefined}
								className={`flex flex-col items-center gap-1 rounded-full px-1 py-2 font-semibold text-[11px] transition-colors ${
									active
										? "hc-glass-active text-foreground"
										: "text-foreground/70 hover:text-foreground"
								}`}
							>
								{href === "/my" ? (
									<HcMark
										className={`h-[18px] w-auto my-[3px] ${active ? "text-hc-teal" : ""}`}
										title=""
									/>
								) : (
									<Icon
										className={`size-6 ${active ? "text-hc-teal" : ""} ${
											active && href === "/my/giving" ? "fill-hc-teal/25" : ""
										}`}
										strokeWidth={active ? 2.25 : 1.9}
										aria-hidden="true"
									/>
								)}
								<span>{label}</span>
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
