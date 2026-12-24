// Heart City Present overlays (docs/07 § 127): countdown, stage timer and
// the message bar. Pure.

/** "Service starts in 4:59" — big in the middle or small in the corner. */
export type Countdown = {
	/** When it reaches zero (ms since 1970). */
	endsAt: number;
	style: "big" | "corner";
	label: string;
	/** At zero: show the logo, start the first item, or just stop. */
	atZero: "logo" | "start" | "stay";
};

/** Stage timer for the preacher (back wall + iPad). */
export type StageTimer = {
	/** Running: when it hits 0:00. Paused: null. */
	endsAt: number | null;
	/** Seconds left while paused. */
	left: number;
	total: number;
};

export type MessageBar = { text: string; key: number };

/** Seconds left (never below 0). */
export function countdownLeft(c: Countdown, now: number): number {
	return Math.max(0, Math.ceil((c.endsAt - now) / 1000));
}

/** Seconds left on the stage timer; negative = over time. */
export function timerLeft(t: StageTimer, now: number): number {
	if (t.endsAt === null) return t.left;
	return Math.ceil((t.endsAt - now) / 1000);
}

/** teal = fine, sunshine = last 2 minutes, coral = over. */
export function timerTone(left: number): "ok" | "soon" | "over" {
	if (left < 0) return "over";
	if (left <= 120) return "soon";
	return "ok";
}

export function startTimer(minutes: number, now: number): StageTimer {
	const total = Math.round(Math.max(1, Math.min(180, minutes)) * 60);
	return { endsAt: now + total * 1000, left: total, total };
}

export function pauseTimer(t: StageTimer, now: number): StageTimer {
	return t.endsAt === null
		? t
		: { ...t, endsAt: null, left: timerLeft(t, now) };
}

export function resumeTimer(t: StageTimer, now: number): StageTimer {
	return t.endsAt !== null ? t : { ...t, endsAt: now + t.left * 1000 };
}

/** "-1:05" for over time. */
export function signedClock(seconds: number): string {
	const neg = seconds < 0;
	const s = Math.abs(seconds);
	const m = Math.floor(s / 60);
	return `${neg ? "-" : ""}${m}:${String(s % 60).padStart(2, "0")}`;
}

/** Countdown to a time today (church clock) or N minutes from now. */
export function countdownEnd(
	input: { minutes: number } | { at: Date },
	now: number,
): number {
	if ("at" in input) return input.at.getTime();
	return (
		now + Math.round(Math.max(0.25, Math.min(120, input.minutes)) * 60_000)
	);
}

/** The nursery line. Only the security code and room — never a name. */
export function nurseryText(code: string, room: string | null): string {
	const where = room ? ` — ${room}` : "";
	return `Parent of ${code.toUpperCase()}, please come to the kids area${where}`;
}

export const MESSAGE_MAX = 120;

/** Clean a typed message: one line, trimmed, length-limited. */
export function cleanMessage(text: string): string {
	return text.replace(/\s+/g, " ").trim().slice(0, MESSAGE_MAX);
}
