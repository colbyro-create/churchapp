"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CONGREGATION_NAV, isCongregationTabActive } from "./nav-config";

/**
 * Congregation app tabs: Home, Giving, Media, Events, Serving. A light,
 * full-width bottom bar (phone-style on every screen); the active tab gets
 * a Coral bar and icon.
 */
export function CongregationNav() {
	const pathname = usePathname();
	return (
		<nav
			aria-label="Main"
			className="fixed inset-x-0 bottom-0 z-40 border-border border-t bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgb(11_46_54/0.25)] backdrop-blur"
		>
			<ul className="mx-auto flex max-w-xl items-stretch justify-around">
				{CONGREGATION_NAV.map(({ href, label, icon: Icon }) => {
					const active = isCongregationTabActive(href, pathname);
					return (
						<li key={href} className="flex-1">
							<Link
								href={href}
								aria-current={active ? "page" : undefined}
								className={`relative flex flex-col items-center gap-1 px-1 pt-2.5 pb-2 text-[11px] transition-colors ${
									active
										? "font-bold text-foreground"
										: "font-medium text-muted-foreground hover:text-foreground"
								}`}
							>
								{active ? (
									<span
										aria-hidden="true"
										className="absolute inset-x-5 top-0 h-[3px] rounded-b bg-hc-coral"
									/>
								) : null}
								<Icon
									className={`size-6 ${active ? "text-hc-coral" : ""}`}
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
