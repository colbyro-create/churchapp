"use client";
// A thin teal bar across the top the instant a link is tapped (docs/07
// § 134), so a tap never feels ignored while the next page loads. It
// finishes when the address changes; a 10-second cap hides it if a tap
// didn't lead anywhere.

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

/** True when a click on this anchor will move to another page here. */
export function isInternalNav(
	a: HTMLAnchorElement,
	e: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">,
	here: URL,
): boolean {
	if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
		return false;
	if (a.target && a.target !== "_self") return false;
	if (a.hasAttribute("download")) return false;
	const href = a.getAttribute("href");
	if (!href || href.startsWith("#")) return false;
	let to: URL;
	try {
		to = new URL(href, here);
	} catch {
		return false;
	}
	if (to.origin !== here.origin) return false;
	// Same page, only a #jump: nothing loads.
	return to.pathname !== here.pathname || to.search !== here.search;
}

function Bar() {
	const pathname = usePathname();
	const search = useSearchParams();
	const [state, setState] = useState<"idle" | "busy" | "done">("idle");
	const cap = useRef<ReturnType<typeof setTimeout> | null>(null);

	// The address changed: finish the bar.
	// biome-ignore lint/correctness/useExhaustiveDependencies: run on navigation
	useEffect(() => {
		setState((s) => (s === "busy" ? "done" : s));
		const t = setTimeout(() => setState("idle"), 250);
		return () => clearTimeout(t);
	}, [pathname, search]);

	useEffect(() => {
		const start = () => {
			setState("busy");
			if (cap.current) clearTimeout(cap.current);
			cap.current = setTimeout(() => setState("idle"), 10000);
		};
		const onClick = (e: MouseEvent) => {
			if (e.defaultPrevented) return;
			const a = (e.target as Element | null)?.closest?.("a");
			if (a && isInternalNav(a, e, new URL(window.location.href))) start();
		};
		document.addEventListener("click", onClick);
		return () => {
			document.removeEventListener("click", onClick);
			if (cap.current) clearTimeout(cap.current);
		};
	}, []);

	if (state === "idle") return null;
	return (
		<div
			aria-hidden="true"
			className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]"
		>
			<div
				className={`h-full bg-hc-teal shadow-[0_0_8px_#0197B2] ${state === "busy" ? "hc-nav-busy" : "w-full opacity-0 transition-all duration-200"}`}
			/>
		</div>
	);
}

export function NavProgress() {
	return (
		<Suspense fallback={null}>
			<Bar />
		</Suspense>
	);
}
