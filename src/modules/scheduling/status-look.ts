// One look for a scheduled person, both apps (docs/07 § 156):
//   not sent yet = white box + mail icon (waits for Send)
//   sent, waiting = sunshine
//   accepted      = teal
//   can't serve   = coral (name crossed out)
export type SpotStatus = "unconfirmed" | "confirmed" | "declined";
export type SpotLook = "notSent" | "waiting" | "accepted" | "declined";

export function spotLook(x: {
	status: SpotStatus;
	notified: boolean;
}): SpotLook {
	if (x.status === "declined") return "declined";
	if (x.status === "confirmed") return x.notified ? "accepted" : "notSent";
	return x.notified ? "waiting" : "notSent";
}

export const SPOT_CLASS: Record<SpotLook, string> = {
	notSent:
		"border border-black/15 bg-white text-hc-deep dark:border-white/25 dark:bg-white/10 dark:text-white",
	waiting: "bg-hc-sun text-hc-deep",
	accepted: "bg-hc-teal-dark text-white",
	declined: "bg-hc-coral text-white",
};

export const SPOT_WORD: Record<SpotLook, string> = {
	notSent: "not sent yet",
	waiting: "waiting",
	accepted: "accepted",
	declined: "can't serve",
};
