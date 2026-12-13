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
		const cls = `flex min-h-12 shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-2xl px-4 py-2.5 font-medium text-base ${
			on
				? "bg-hc-teal-dark font-semibold text-white dark:bg-hc-teal dark:text-hc-deep"
				: t.soon
					? "text-muted-foreground"
					: "border border-border bg-card hover:bg-muted md:border-transparent md:bg-transparent"
		}`;
		const body = (
			<>
				<span>{t.label}</span>
				{t.soon ? (
					<span className="text-xs uppercase tracking-wide">Soon</span>
				) : t.badge ? (
					<span className="rounded-full bg-hc-teal/20 px-2.5 py-0.5 font-semibold text-sm">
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
		<nav aria-label={label} className="md:w-48 md:shrink-0 lg:w-56">
			<ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-col md:gap-1 md:overflow-visible md:px-0">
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
