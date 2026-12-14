// Group leader updates (docs/07 § 89) — pure rules, no database.
// A leader posts one short note ("No group this Tuesday"). It sits first in
// the group, on the member's group card, and goes out as a chat message
// (which sends the app alert). It hides itself after its last day.

export const UPDATE_MAX_LENGTH = 280;
/** The furthest ahead a leader can keep an update up. */
export const UPDATE_MAX_DAYS = 60;

export type GroupUpdate = {
	text: string;
	postedAt: Date;
	/** Last day it shows, "YYYY-MM-DD" (church time). */
	until: string;
	byName: string | null;
};

/** "YYYY-MM-DD" + n days. */
export function addDaysKey(key: string, days: number): string {
	const d = new Date(`${key}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday for a "YYYY-MM-DD". */
export function weekdayOf(key: string): number {
	return new Date(`${key}T12:00:00Z`).getUTCDay();
}

/**
 * Suggested last day: the group's next meeting day (today counts), so
 * "No group this Tuesday" goes away on Wednesday. No meeting day: a week.
 */
export function defaultUpdateUntil(
	todayKey: string,
	meetsDay: number | null,
): string {
	if (meetsDay == null || meetsDay < 0 || meetsDay > 6) {
		return addDaysKey(todayKey, 7);
	}
	const gap = (meetsDay - weekdayOf(todayKey) + 7) % 7;
	return addDaysKey(todayKey, gap);
}

/** Whether a last day is allowed: today up to UPDATE_MAX_DAYS ahead. */
export function untilAllowed(until: string, todayKey: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) return false;
	return until >= todayKey && until <= addDaysKey(todayKey, UPDATE_MAX_DAYS);
}

/** The update to show, or null when there is none or its last day passed. */
export function activeUpdate(
	g: {
		updateText: string | null;
		updatePostedAt: Date | null;
		updateUntil: Date | null;
		byName?: string | null;
	},
	todayKey: string,
): GroupUpdate | null {
	if (!g.updateText || !g.updatePostedAt || !g.updateUntil) return null;
	const until = g.updateUntil.toISOString().slice(0, 10);
	if (until < todayKey) return null;
	return {
		text: g.updateText,
		postedAt: g.updatePostedAt,
		until,
		byName: g.byName ?? null,
	};
}

/** What goes into the group chat (and the app alert) when one is posted. */
export function updateChatText(text: string): string {
	return `📌 Update: ${text}`;
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function timeAgo(then: Date, now: Date): string {
	const mins = Math.max(
		0,
		Math.floor((now.getTime() - then.getTime()) / 60000),
	);
	if (mins < 1) return "just now";
	if (mins < 60) return `${mins} min ago`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return `${hours} h ago`;
	const days = Math.floor(hours / 24);
	return days === 1 ? "yesterday" : `${days} days ago`;
}
