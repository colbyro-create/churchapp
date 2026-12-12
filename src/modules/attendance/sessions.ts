// Sessions of a check-in event (docs/07 § 68). Pure.
//
// A session is one time the event happens. Sunday plans and calendar dates
// are listed straight from Services / the calendar; a `checkin_sessions` row
// is only made when someone first counts it. Keys in links:
//   s_<sessionId>          a stored session
//   p_<servicePlanId>      a plan with no session yet
//   e_<eventId>            a calendar date with no session yet
//   d_<YYYY-MM-DD>_<HHMM>  a date typed in by hand

export type SessionKey =
	| { kind: "session"; id: string }
	| { kind: "plan"; id: string }
	| { kind: "event"; id: string }
	| { kind: "date"; day: string; time: string };

const ID = /^[\w-]{1,40}$/;

export function parseSessionKey(raw: string): SessionKey | null {
	const m = /^([spe])_(.+)$/.exec(raw);
	if (m && ID.test(m[2])) {
		const kind = m[1] === "s" ? "session" : m[1] === "p" ? "plan" : "event";
		return { kind, id: m[2] };
	}
	const d = /^d_(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})$/.exec(raw);
	if (d) {
		const hh = Number(d[2]);
		const mm = Number(d[3]);
		const date = new Date(`${d[1]}T00:00:00Z`);
		if (
			hh < 24 &&
			mm < 60 &&
			!Number.isNaN(date.getTime()) &&
			date.toISOString().slice(0, 10) === d[1]
		) {
			return { kind: "date", day: d[1], time: `${d[2]}:${d[3]}` };
		}
	}
	return null;
}

export function sessionKeyString(k: SessionKey): string {
	switch (k.kind) {
		case "session":
			return `s_${k.id}`;
		case "plan":
			return `p_${k.id}`;
		case "event":
			return `e_${k.id}`;
		case "date":
			return `d_${k.day}_${k.time.replace(":", "")}`;
	}
}

/** A time the event happens, from Services or the calendar. */
export type Occurrence = {
	startsAt: Date;
	title: string;
	servicePlanId: string | null;
	eventId: string | null;
};

export type StoredSession = {
	id: string;
	startsAt: Date;
	servicePlanId: string | null;
	eventId: string | null;
	note: string | null;
	/** Sum of its headcounts. */
	total: number;
	counted: number;
};

export type SessionRow = {
	key: string;
	startsAt: Date;
	title: string | null;
	sessionId: string | null;
	servicePlanId: string | null;
	eventId: string | null;
	note: string | null;
	total: number | null;
};

/**
 * Plans / calendar dates plus stored sessions, one row each, newest first.
 * A stored session takes the place of the plan or date it was made from.
 */
export function mergeSessions(
	occurrences: ReadonlyArray<Occurrence>,
	stored: ReadonlyArray<StoredSession>,
): SessionRow[] {
	const byPlan = new Map(
		stored.filter((s) => s.servicePlanId).map((s) => [s.servicePlanId, s]),
	);
	const byEvent = new Map(
		stored.filter((s) => s.eventId).map((s) => [s.eventId, s]),
	);
	const used = new Set<string>();
	const rows: SessionRow[] = [];
	for (const o of occurrences) {
		const s =
			(o.servicePlanId ? byPlan.get(o.servicePlanId) : undefined) ??
			(o.eventId ? byEvent.get(o.eventId) : undefined);
		if (s && !used.has(s.id)) {
			used.add(s.id);
			rows.push(fromStored(s, o.title));
			continue;
		}
		rows.push({
			key: o.servicePlanId ? `p_${o.servicePlanId}` : `e_${o.eventId}`,
			startsAt: o.startsAt,
			title: o.title,
			sessionId: null,
			servicePlanId: o.servicePlanId,
			eventId: o.eventId,
			note: null,
			total: null,
		});
	}
	for (const s of stored) {
		if (!used.has(s.id)) rows.push(fromStored(s, null));
	}
	return rows.sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
}

function fromStored(s: StoredSession, title: string | null): SessionRow {
	return {
		key: `s_${s.id}`,
		startsAt: s.startsAt,
		title,
		sessionId: s.id,
		servicePlanId: s.servicePlanId,
		eventId: s.eventId,
		note: s.note,
		total: s.counted ? s.total : null,
	};
}

/** "HH:MM" 24-hour → true when it's a real time. */
export function isTime(s: unknown): s is string {
	return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** Biggest headcount anyone can type for one group. */
export const MAX_COUNT = 10_000;

/** Turn typed numbers into whole counts; blanks are skipped (not zero). */
export function cleanCounts(
	raw: Record<string, unknown>,
	allowed: ReadonlySet<string>,
): { counts: Record<string, number>; cleared: string[] } | { error: string } {
	const counts: Record<string, number> = {};
	const cleared: string[] = [];
	for (const [key, v] of Object.entries(raw)) {
		if (!allowed.has(key)) continue;
		const s = String(v ?? "").trim();
		if (s === "") {
			cleared.push(key);
			continue;
		}
		if (!/^\d+$/.test(s)) return { error: "Counts must be whole numbers." };
		const n = Number(s);
		if (n > MAX_COUNT) return { error: `Counts can't be over ${MAX_COUNT}.` };
		counts[key] = n;
	}
	return { counts, cleared };
}
