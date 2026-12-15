"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Re-reads the page from the server every `seconds` while it's on screen
 * (e.g. the Sunday run sheet, docs/07 § 101). Pauses when the tab is hidden.
 */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
	const router = useRouter();
	useEffect(() => {
		const id = window.setInterval(() => {
			if (document.visibilityState === "visible") router.refresh();
		}, seconds * 1000);
		return () => window.clearInterval(id);
	}, [router, seconds]);
	return null;
}
