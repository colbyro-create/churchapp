"use client";

// Left-hand tabs on a group's page in the leader app (docs/07 § 38).
// On a phone they become one swipeable row under the header.

import Link from "next/link";
import { usePathname } from "next/navigation";

export type GroupTab = {
	href: string;
	label: string;
	badge?: number;
	/** Not built yet — shown greyed with "Soon". */
	soon?: boolean;
	section?: "reports";
};

export function GroupTabs({
	tabs,
	label = "Group",
	reportsLabel = "Reports",
}: {
	tabs: GroupTab[];
	label?: string;
	reportsLabel?: string;
}) {
	const pathname = usePathname();
	const main = tabs.filter((t) => t.section !== "reports");
	const reports = tabs.filter((t) => t.section === "reports");
	const item = (t: GroupTab) => {
		const on = pathname === t.href;
		const cls = `flex shrink-0 items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm ${
			on
				? "bg-hc-teal/15 font-semibold text-hc-teal-dark dark:text-hc-teal"
				: t.soon
					? "text-muted-foreground"
					: "hover:bg-accent"
		}`;
		const body = (
			<>
				<span>{t.label}</span>
				{t.soon ? (
					<span className="text-[10px] uppercase tracking-wide">Soon</span>
				) : t.badge ? (
					<span className="rounded-full bg-hc-teal/20 px-2 text-hc-teal-dark text-xs dark:text-hc-teal">
						{t.badge}
					</span>
				) : null}
			</>
		);
		return (
			<li key={t.href}>
				{t.soon ? (
					<span className={cls} aria-disabled="true">
						{body}
					</span>
				) : (
					<Link
						href={t.href}
						className={cls}
						aria-current={on ? "page" : undefined}
					>
						{body}
					</Link>
				)}
			</li>
		);
	};
	return (
		<nav aria-label={label} className="md:w-40 md:shrink-0 lg:w-48">
			<ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0">
				{main.map(item)}
				{reports.length ? (
					<li className="hidden px-3 pt-4 pb-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide md:block">
						{reportsLabel}
					</li>
				) : null}
				{reports.map(item)}
			</ul>
		</nav>
	);
}
