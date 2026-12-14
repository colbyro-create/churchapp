// "Open" / "Closed" / "Full · waitlist" for leader screens (docs/07 § 56).

import type { WindowState } from "./rules";

export function registrationStatus(r: {
	window: WindowState;
	spotsLeft?: number | null;
}): { text: string; open: boolean } {
	if (!r.window.open) {
		return {
			text: {
				draft: "Draft",
				pending: "Waiting for approval",
				closed: "Closed",
				not_yet: "Opens soon",
				ended: "Ended",
			}[r.window.reason],
			open: false,
		};
	}
	if (r.spotsLeft === 0) return { text: "Full · waitlist", open: true };
	return { text: "Open", open: true };
}
