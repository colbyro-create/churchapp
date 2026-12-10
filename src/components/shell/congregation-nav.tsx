"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CONGREGATION_NAV, isCongregationTabActive } from "./nav-config";

/**
 * Congregation app tabs: Home, Events, Family, Groups, Profile. Same
 * floating pill / phone tab bar as the leader app.
 */
export function CongregationNav() {
	const pathname = usePathname();
	return (
		<nav
			aria-label="Main"
			className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:inset-x-auto sm:bottom-5 sm:left-1/2 sm:-translate-x-1/2 sm:rounded-full sm:border sm:pb-0 sm:shadow-2xl"
		>
			<ul className="mx-auto flex max-w-md items-stretch justify-around sm:max-w-none sm:gap-1 sm:p-1.5">
				{CONGREGATION_NAV.map(({ href, label, icon: Icon }) => {
					const active = isCongregationTabActive(href, pathname);
					return (
						<li key={href} className="flex-1 sm:flex-none">
							<Link
								href={href}
								aria-current={active ? "page" : undefined}
								className={`flex flex-col items-center gap-0.5 px-2 py-2 text-[11px] font-medium transition-colors sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:text-sm ${
									active
										? "text-primary sm:bg-primary sm:text-primary-foreground"
										: "text-muted-foreground hover:text-foreground"
								}`}
							>
								<Icon className="size-5 sm:size-4" aria-hidden="true" />
								<span>{label}</span>
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
