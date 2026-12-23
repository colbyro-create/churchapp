// Heart City Present (docs/07 § 125): the operator window talks to the
// projector and back-wall windows on the same computer. BroadcastChannel
// needs no internet, so a dropped connection never stops the screens.

import type { Frame } from "./frame";

export type PresentMessage =
	| { type: "frame"; frame: Frame }
	/** A screen just opened and wants the current frame. */
	| { type: "hello" };

export function channelName(planId: string): string {
	return `hc-present:${planId}`;
}

export function openChannel(planId: string): BroadcastChannel | null {
	if (typeof BroadcastChannel === "undefined") return null;
	return new BroadcastChannel(channelName(planId));
}
