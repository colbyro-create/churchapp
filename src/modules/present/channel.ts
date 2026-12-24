// Heart City Present (docs/07 §§ 125–126): the operator window talks to the
// projector, back-wall and lobby windows on the same computer.
// BroadcastChannel needs no internet, so a dropped connection never stops the
// screens.

import type { Frame } from "./frame";

export type PresentMessage =
	| { type: "frame"; frame: Frame }
	/** A screen just opened and wants the current frame. */
	| { type: "hello" }
	/** Operator → projector: jump the playing video to `t` seconds. */
	| { type: "seek"; key: number; t: number }
	/** Projector → everyone: where the playing video is. */
	| { type: "status"; status: VideoStatus };

export type VideoStatus = {
	/** The Showing key this is about. */
	key: number;
	t: number;
	duration: number;
	paused: boolean;
	ended: boolean;
	/** The browser wouldn't play sound until the projector window is clicked. */
	blocked: boolean;
};

/** The windows the operator can open (docs/07 § 127 adds "stream"). */
export type ScreenKind = "projector" | "stage" | "lobby" | "stream";
export const SCREEN_KINDS: ScreenKind[] = [
	"projector",
	"stage",
	"lobby",
	"stream",
];

export function channelName(planId: string): string {
	return `hc-present:${planId}`;
}

export function openChannel(planId: string): BroadcastChannel | null {
	if (typeof BroadcastChannel === "undefined") return null;
	return new BroadcastChannel(channelName(planId));
}
