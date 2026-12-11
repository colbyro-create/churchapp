"use client";

// Tabs across the top of a registration in the leader app (docs/07 § 56):
// Registrations · Payments · Assignments · Configuration · Automations.
// A tab is "on" for its own page and anything under it.

import Link from "next/link";
import { usePathname } from "next/navigation";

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
		<nav
			aria-label="Registration"
			className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0"
		>
			<ul className="flex min-w-max gap-1 border-border border-b">
				{tabs.map((t) => {
					const active = on(t);
					const cls = `-mb-px flex items-center gap-1.5 rounded-t-xl border px-4 py-2 text-sm ${
						active
							? "border-border border-b-background bg-background font-semibold"
							: "border-transparent bg-muted/60 text-muted-foreground hover:text-foreground"
					}`;
					return (
						<li key={t.href}>
							{t.soon ? (
								<span
									className={`${cls} cursor-default opacity-70`}
									aria-disabled="true"
								>
									{t.label}
									<span className="text-[10px] uppercase tracking-wide">
										Soon
									</span>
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
