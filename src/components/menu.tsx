"use client";

// A small drop-down menu (⚙, "Actions", a row's ⋮). Built on <details> so
// it works before the page's JavaScript loads; once loaded it also closes
// on a tap outside, on Escape, or after a choice. Items are plain links
// and forms passed in as children; style them with `menuItem`
// from ./menu-item (a plain module, so server pages can use it too).

import { useEffect, useRef } from "react";

export function Menu({
	label,
	children,
	align = "right",
	className = "",
	summaryClassName = "",
}: {
	/** What's on the button (text and/or icon). */
	label: React.ReactNode;
	children: React.ReactNode;
	align?: "left" | "right";
	className?: string;
	summaryClassName?: string;
}) {
	const ref = useRef<HTMLDetailsElement>(null);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const close = (e: Event) => {
			if (!el.open) return;
			if (e instanceof KeyboardEvent) {
				if (e.key === "Escape") el.open = false;
				return;
			}
			if (!el.contains(e.target as Node)) el.open = false;
		};
		document.addEventListener("pointerdown", close);
		document.addEventListener("keydown", close);
		return () => {
			document.removeEventListener("pointerdown", close);
			document.removeEventListener("keydown", close);
		};
	}, []);
	return (
		<details ref={ref} className={`relative ${className}`}>
			<summary
				className={`flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden ${summaryClassName}`}
			>
				{label}
			</summary>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: closes the menu after a link/button inside it was used; those are keyboard-reachable themselves. */}
			<div
				onClick={(e) => {
					if ((e.target as HTMLElement).closest("a,button"))
						setTimeout(() => {
							if (ref.current) ref.current.open = false;
						}, 0);
				}}
				className={`absolute z-30 mt-1 flex min-w-48 flex-col rounded-xl border border-border bg-popover p-1 text-popover-foreground text-sm shadow-lg ${align === "right" ? "right-0" : "left-0"}`}
			>
				{children}
			</div>
		</details>
	);
}
