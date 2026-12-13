"use client";

// Tabs across the top of a registration in the leader app (docs/07 § 56):
// Registrations · Payments · Assignments · Configuration · Automations.
// A tab is "on" for its own page and anything under it.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { bigTab, bigTabSoon, bigTabsRow } from "@/components/big-tabs";

export type RegTab = {
	href: string;
	label: string;
	/** Other paths that light this tab. */
	also?: string[];
	/** Not built yet: greyed with "Soon". */
	soon?: boolean;
	/** Match only this exact page (plus `also`). */
	exact?: boolean;
};

export function RegTabs({ tabs }: { tabs: RegTab[] }) {
	const pathname = usePathname();
	const on = (t: RegTab) =>
		pathname === t.href ||
		(!t.exact && pathname.startsWith(`${t.href}/`)) ||
		(t.also ?? []).some((a) => pathname === a || pathname.startsWith(`${a}/`));
	return (
		<nav aria-label="Registration" className={bigTabsRow}>
			<ul className="contents">
				{tabs.map((t) => {
					const active = on(t);
					const cls = t.soon ? bigTabSoon : bigTab(active);
					return (
						<li key={t.href}>
							{t.soon ? (
								<span className={cls} aria-disabled="true">
									{t.label}
									<span className="text-xs uppercase tracking-wide">Soon</span>
								</span>
							) : (
								<Link
									href={t.href}
									className={cls}
									aria-current={active ? "page" : undefined}
								>
									{t.label}
								</Link>
							)}
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
