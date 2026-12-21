"use client";

// Leader app side menu (docs/07 § 117): every section the person may open,
// down the left on iPad and computer. iPad upright (md) shows icons only;
// wide screens (lg) show names too and can be folded to icons by choice
// (remembered on this device). Coral numbers = things waiting for you.
// Always Deep Water, in light and dark mode (look C, docs/07 § 122).

import { House, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import { activeSection, SECTIONS } from "./nav-config";
import { badgeLabel, NAV_FOLD_COOKIE } from "./nav-rules";
import type { SectionBadges } from "./section-badges";

function Count({
	badges,
	k,
	folded,
}: {
	badges: Promise<SectionBadges>;
	k: string;
	folded: boolean;
}) {
	const n = use(badges)[k]?.count ?? 0;
	if (!n) return null;
	return (
		<span
			className={
				folded
					? "absolute top-1.5 right-1.5 size-2.5 rounded-full bg-hc-coral ring-2 ring-hc-deep"
					: "absolute top-1.5 right-1.5 size-2.5 rounded-full bg-hc-coral ring-2 ring-hc-deep lg:static lg:ml-auto lg:size-auto lg:min-w-6 lg:px-2 lg:text-center lg:font-bold lg:text-white lg:text-xs lg:leading-6 lg:ring-0"
			}
		>
			<span className={folded ? "sr-only" : "sr-only lg:not-sr-only"}>
				{badgeLabel(n)}
			</span>
			<span className="sr-only"> waiting</span>
		</span>
	);
}

export function SideNav({
	allowed,
	badges,
	initialFolded,
}: {
	allowed: string[];
	badges: Promise<SectionBadges>;
	initialFolded: boolean;
}) {
	const pathname = usePathname();
	const on = pathname === "/" ? "home" : activeSection(pathname);
	const [folded, setFolded] = useState(initialFolded);
	const items = SECTIONS.filter((s) => allowed.includes(s.key));
	// Names show on wide screens unless folded.
	const label = folded ? "sr-only" : "sr-only lg:not-sr-only lg:truncate";
	const row = folded
		? "justify-center"
		: "justify-center lg:justify-start lg:px-3";

	function toggle() {
		const next = !folded;
		setFolded(next);
		// biome-ignore lint/suspicious/noDocumentCookie: tiny per-device preference, read server-side to avoid a jump.
		document.cookie = `${NAV_FOLD_COOKIE}=${next ? "folded" : "open"}; path=/; max-age=31536000; samesite=lax`;
	}

	const link = (
		key: string,
		href: string,
		name: string,
		Icon: typeof House,
	) => {
		const active = on === key;
		return (
			<li key={key}>
				<Link
					href={href}
					title={name}
					aria-current={active ? "page" : undefined}
					className={`relative flex h-12 items-center gap-3 rounded-2xl font-semibold text-base transition ${row} ${
						active
							? "bg-white text-hc-deep shadow-sm"
							: "text-white/85 hover:bg-white/10"
					}`}
				>
					<Icon className="size-5.5 shrink-0" aria-hidden="true" />
					<span className={label}>{name}</span>
					{key === "home" ? null : (
						<Suspense fallback={null}>
							<Count badges={badges} k={key} folded={folded} />
						</Suspense>
					)}
				</Link>
			</li>
		);
	};

	return (
		<aside
			className={`hc-chrome dark sticky top-0 hidden h-dvh shrink-0 flex-col self-start bg-hc-deep px-3 py-4 text-white md:flex ${
				folded ? "w-20" : "w-20 lg:w-64"
			}`}
		>
			<Link
				href="/"
				aria-label="Heart City Church leader app home"
				className={`mb-4 flex h-11 items-center gap-2.5 ${row}`}
			>
				<HcMark className="h-6 w-auto shrink-0 text-hc-teal" title="" />
				<span
					className={`${label} font-extrabold font-heading text-lg text-white`}
				>
					Leaders
				</span>
			</Link>
			<nav aria-label="Sections" className="min-h-0 flex-1 overflow-y-auto">
				<ul className="flex flex-col gap-1">
					{link("home", "/", "Home", House)}
					<li aria-hidden="true" className="mx-2 my-2 h-px bg-border" />
					{items.map((s) => link(s.key, s.href, s.label, s.icon))}
				</ul>
			</nav>
			<button
				type="button"
				onClick={toggle}
				className="mt-3 hidden h-11 items-center gap-3 rounded-2xl px-3 text-sm text-white/75 hover:bg-white/10 lg:flex"
				aria-label={folded ? "Show menu names" : "Fold menu to icons"}
				title={folded ? "Show menu names" : "Fold menu to icons"}
			>
				{folded ? (
					<PanelLeftOpen className="mx-auto size-5" aria-hidden="true" />
				) : (
					<>
						<PanelLeftClose className="size-5" aria-hidden="true" />
						Fold menu
					</>
				)}
			</button>
		</aside>
	);
}
