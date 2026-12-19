"use client";

// Counts a members-app page view each time the page changes (docs/07 §
// 110). Sends only the page's address; nothing on the screen.

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { recordViewAction } from "../actions";

export function ViewBeacon() {
	const pathname = usePathname();
	const last = useRef<string | null>(null);
	useEffect(() => {
		if (!pathname || last.current === pathname) return;
		last.current = pathname;
		void recordViewAction(pathname).catch(() => {});
	}, [pathname]);
	return null;
}
