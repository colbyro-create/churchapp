// Pure group rules (docs/07 § 37): no I/O, unit-tested.

import type { JoinMode } from "./schema";

/** What tapping Join does for a group with this join mode. */
export function joinOutcome(mode: JoinMode): "active" | "pending" | "refused" {
	if (mode === "open") return "active";
	if (mode === "request") return "pending";
	return "refused";
}

export type RosterPerson = {
	personId: string;
	isChild: boolean;
	householdId: string | null;
};

/**
 * Children (18 and under) in a roster are shown only to people who may see
 * children (admins, staff) and to their own family. Everyone else sees how
 * many are hidden, never who.
 */
export function visibleRoster<T extends RosterPerson>(
	rows: T[],
	viewer: { seesMinors: boolean; familyPersonIds: ReadonlySet<string> },
): { shown: T[]; hiddenChildren: number } {
	const shown: T[] = [];
	let hiddenChildren = 0;
	for (const r of rows) {
		if (
			!r.isChild ||
			viewer.seesMinors ||
			viewer.familyPersonIds.has(r.personId)
		) {
			shown.push(r);
		} else {
			hiddenChildren += 1;
		}
	}
	return { shown, hiddenChildren };
}

// ─── Meeting schedule ──────────────────────────────────────────────────────

const DAYS = [
	"Sundays",
	"Mondays",
	"Tuesdays",
	"Wednesdays",
	"Thursdays",
	"Fridays",
	"Saturdays",
];

/** "19:00" → "7 PM", "18:30" → "6:30 PM". */
export function formatClock(hhmm: string): string {
	const [h = 0, m = 0] = hhmm.split(":").map(Number);
	const suffix = h < 12 ? "AM" : "PM";
	const h12 = h % 12 === 0 ? 12 : h % 12;
	return m === 0
		? `${h12} ${suffix}`
		: `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export type MeetingFields = {
	meetsEvery: "weekly" | "biweekly" | "monthly" | null;
	meetsDay: number | null;
	meetsStart: string | null;
	meetsEnd: string | null;
	/** Extra words (or the whole schedule when there's no pattern). */
	schedule: string | null;
};

/**
 * "Meets weekly on Sundays from 7–8 PM". Falls back to the free-text
 * schedule; a pattern plus free text reads "… · Starts Jan 12".
 */
export function scheduleText(f: MeetingFields): string | null {
	let pattern: string | null = null;
	if (
		f.meetsEvery &&
		f.meetsDay !== null &&
		f.meetsDay >= 0 &&
		f.meetsDay <= 6
	) {
		const how = {
			weekly: "weekly",
			biweekly: "every other week",
			monthly: "monthly",
		}[f.meetsEvery];
		pattern = `Meets ${how} on ${DAYS[f.meetsDay]}`;
		if (f.meetsStart && f.meetsEnd) {
			const a = formatClock(f.meetsStart);
			const b = formatClock(f.meetsEnd);
			// "7–8 PM" when both share AM/PM.
			const same = a.slice(-2) === b.slice(-2);
			pattern += ` from ${same ? a.slice(0, -3) : a}–${b}`;
		} else if (f.meetsStart) {
			pattern += ` at ${formatClock(f.meetsStart)}`;
		}
	}
	const extra = f.schedule?.trim() || null;
	if (pattern && extra) return `${pattern} · ${extra}`;
	return pattern ?? extra;
}

// ─── Taking new people ─────────────────────────────────────────────────────

export type Enrollment =
	| { open: true; mode: "open" | "request" }
	| { open: false; reason: "closed" | "date" | "full" };

/**
 * Is the group taking people? Closed by hand, past its auto-close date
 * (compared as church-calendar dates, "YYYY-MM-DD"), or at its size limit.
 */
export function enrollment(
	g: {
		joinMode: "open" | "request" | "closed";
		autoCloseOn: string | null;
		closeAtCount: number | null;
	},
	activeCount: number,
	todayKey: string,
): Enrollment {
	if (g.joinMode === "closed") return { open: false, reason: "closed" };
	if (g.autoCloseOn && todayKey >= g.autoCloseOn) {
		return { open: false, reason: "date" };
	}
	if (g.closeAtCount !== null && activeCount >= g.closeAtCount) {
		return { open: false, reason: "full" };
	}
	return { open: true, mode: g.joinMode };
}

/** Did this change push membership over the alert number? */
export function crossedAlert(
	alertAtCount: number | null,
	before: number,
	after: number,
): boolean {
	return (
		alertAtCount !== null && before <= alertAtCount && after > alertAtCount
	);
}

/** Who may see a group page in the members app. */
export function canSeeGroup(
	visibility: "public" | "link" | "private",
	opts: { familyInGroup: boolean; leaderViewer: boolean },
): boolean {
	if (visibility !== "private") return true;
	return opts.familyInGroup || opts.leaderViewer;
}

/**
 * A group whose events can be shared by link (docs/07 § 112): Public or
 * Link only, and not the church-wide prayer group.
 */
export function isShareableGroup(g: {
	visibility: string;
	everyone?: boolean;
}): boolean {
	return g.visibility !== "private" && !g.everyone;
}
