"use client";

// Big tabs across the top of a section (People, …) (docs/07 § 75). The tab
// whose link best matches the page lights up; anything else under the
// section lights the `fallback` tab. Extra tabs go in a "More" menu.

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { bigTab, bigTabsRow } from "./big-tabs";
import { Menu } from "./menu";
import { menuItem } from "./menu-item";

export type SectionTab = {
	href: string;
	label: string;
	/** Light up for this exact path only. */
	exact?: boolean;
	/** Lit when no other tab matches. */
	fallback?: boolean;
};

function matchLength(t: SectionTab, path: string): number {
	if (path === t.href) return t.href.length + 1;
	if (!t.exact && path.startsWith(`${t.href}/`)) return t.href.length;
	return -1;
}

export function activeTab(
	tabs: SectionTab[],
	path: string,
): SectionTab | undefined {
	let best: SectionTab | undefined;
	let len = -1;
	for (const t of tabs) {
		const n = matchLength(t, path);
		if (n > len) {
			best = t;
			len = n;
		}
	}
	return best ?? tabs.find((t) => t.fallback);
}

export function SectionTabs({
	label,
	tabs,
	more = [],
}: {
	label: string;
	tabs: SectionTab[];
	more?: SectionTab[];
}) {
	const path = usePathname();
	const on = activeTab([...tabs, ...more], path);
	const moreOn = more.some((t) => t === on);
	return (
		<nav aria-label={label} className={`${bigTabsRow} print:hidden`}>
			{tabs.map((t) => (
				<Link
					key={t.href}
					href={t.href}
					aria-current={t === on ? "page" : undefined}
					className={bigTab(t === on)}
				>
					{t.label}
				</Link>
			))}
			{/* Phones: the extra tabs just continue the swipeable row (a menu
			    would be cut off by it). Wider screens: a "More" menu. */}
			{more.map((t) => (
				<Link
					key={`m-${t.href}`}
					href={t.href}
					aria-current={t === on ? "page" : undefined}
					className={bigTab(t === on, "sm:hidden")}
				>
					{t.label}
				</Link>
			))}
			{more.length > 0 ? (
				<Menu
					className="hidden sm:block"
					align="right"
					label={
						<>
							{moreOn && on ? on.label : "More"}
							<ChevronDown className="size-5" aria-hidden="true" />
						</>
					}
					summaryClassName={bigTab(moreOn)}
				>
					{more.map((t) => (
						<Link
							key={t.href}
							href={t.href}
							aria-current={t === on ? "page" : undefined}
							className={`${menuItem} min-h-12 text-base`}
						>
							{t.label}
						</Link>
					))}
				</Menu>
			) : null}
		</nav>
	);
}
