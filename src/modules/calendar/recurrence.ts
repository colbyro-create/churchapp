// Repeating events (docs/07 § 29). We store a small, standard RRULE
// subset on the first occurrence and save every occurrence as its own row.
// Pure; unit-tested.
//
//   FREQ=DAILY|WEEKLY|MONTHLY|YEARLY;INTERVAL=n
//   BYDAY=SU,MO   (weekly)      BYDAY=1SU / -1SU (monthly: nth / last)
//   BYMONTHDAY=15 (monthly)
//   UNTIL=YYYYMMDD | COUNT=n

import { addDays, weekday, type Ymd, ymd } from "./grid";

export const MAX_OCCURRENCES = 200;
export const MAX_YEARS = 2;

const CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
const DAY_NAMES = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
];
const ORDINALS: Record<string, string> = {
	"1": "first",
	"2": "second",
	"3": "third",
	"4": "fourth",
	"-1": "last",
};

export type Rule = {
	freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
	interval: number;
	/** Weekly: weekdays 0–6. */
	byDays?: number[];
	/** Monthly "nth weekday": n is 1–4 or -1 (last). */
	nth?: { n: number; day: number };
	/** Monthly "day of month". */
	monthDay?: number;
	until?: Ymd;
	count?: number;
};

export function formatRule(r: Rule): string {
	const parts = [`FREQ=${r.freq}`];
	if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
	if (r.byDays?.length)
		parts.push(`BYDAY=${r.byDays.map((d) => CODES[d]).join(",")}`);
	if (r.nth) parts.push(`BYDAY=${r.nth.n}${CODES[r.nth.day]}`);
	if (r.monthDay) parts.push(`BYMONTHDAY=${r.monthDay}`);
	if (r.until) parts.push(`UNTIL=${r.until.replaceAll("-", "")}`);
	else if (r.count) parts.push(`COUNT=${r.count}`);
	return parts.join(";");
}

export function parseRule(text: string): Rule | null {
	const kv = new Map(
		text.split(";").map((p) => {
			const [k, v] = p.split("=");
			return [k?.trim().toUpperCase(), (v ?? "").trim().toUpperCase()] as const;
		}),
	);
	const freq = kv.get("FREQ");
	if (
		freq !== "DAILY" &&
		freq !== "WEEKLY" &&
		freq !== "MONTHLY" &&
		freq !== "YEARLY"
	)
		return null;
	const interval = Number(kv.get("INTERVAL") ?? 1);
	if (!Number.isInteger(interval) || interval < 1 || interval > 30) return null;
	const r: Rule = { freq, interval };
	const byDay = kv.get("BYDAY");
	if (byDay) {
		const nth = /^(-1|[1-4])(SU|MO|TU|WE|TH|FR|SA)$/.exec(byDay);
		if (freq === "MONTHLY" && nth) {
			r.nth = {
				n: Number(nth[1]),
				day: CODES.indexOf(nth[2] as (typeof CODES)[number]),
			};
		} else if (freq === "WEEKLY") {
			const days = byDay
				.split(",")
				.map((c) => CODES.indexOf(c as (typeof CODES)[number]));
			if (days.some((d) => d < 0)) return null;
			r.byDays = [...new Set(days)].sort();
		} else return null;
	}
	const md = kv.get("BYMONTHDAY");
	if (md) {
		const n = Number(md);
		if (freq !== "MONTHLY" || !Number.isInteger(n) || n < 1 || n > 31)
			return null;
		r.monthDay = n;
	}
	const until = kv.get("UNTIL");
	if (until) {
		const m = /^(\d{4})(\d{2})(\d{2})/.exec(until);
		if (!m) return null;
		r.until = `${m[1]}-${m[2]}-${m[3]}`;
	}
	const count = kv.get("COUNT");
	if (count) {
		const n = Number(count);
		if (!Number.isInteger(n) || n < 1) return null;
		r.count = Math.min(n, MAX_OCCURRENCES);
	}
	if (!r.until && !r.count) return null; // every series has an end
	return r;
}

function parts(d: Ymd) {
	const [y, m, day] = d.split("-").map(Number);
	return { y, m, day };
}

function daysInMonth(y: number, m: number) {
	return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** nth (1–4, or -1 = last) weekday of a month, or null if it doesn't exist. */
export function nthWeekday(
	y: number,
	m: number,
	n: number,
	day: number,
): Ymd | null {
	if (n === -1) {
		const last = ymd(y, m, daysInMonth(y, m));
		return addDays(last, -((weekday(last) - day + 7) % 7));
	}
	const first = ymd(y, m, 1);
	const d = 1 + ((day - weekday(first) + 7) % 7) + (n - 1) * 7;
	return d <= daysInMonth(y, m) ? ymd(y, m, d) : null;
}

/** Which week of the month a date is in, for "first Sunday" etc. (5th → last). */
export function nthOf(d: Ymd): number {
	const { y, m, day } = parts(d);
	if (day + 7 > daysInMonth(y, m)) return -1;
	return Math.ceil(day / 7);
}

/** Every date the rule produces, starting on or after `first`. */
export function expandDates(rule: Rule, first: Ymd): Ymd[] {
	const { y: fy, m: fm, day: fd } = parts(first);
	const hardStop = ymd(fy + MAX_YEARS, fm, fd);
	const stop = rule.until && rule.until < hardStop ? rule.until : hardStop;
	const limit = Math.min(rule.count ?? MAX_OCCURRENCES, MAX_OCCURRENCES);
	const out: Ymd[] = [];
	const push = (d: Ymd | null) => {
		if (d && d >= first && d <= stop && out.length < limit) out.push(d);
	};
	const done = () => out.length >= limit;

	if (rule.freq === "DAILY") {
		for (let d = first; d <= stop && !done(); d = addDays(d, rule.interval))
			push(d);
	} else if (rule.freq === "WEEKLY") {
		const days = rule.byDays?.length ? rule.byDays : [weekday(first)];
		let weekStart = addDays(first, -weekday(first));
		while (weekStart <= stop && !done()) {
			for (const wd of days) push(addDays(weekStart, wd));
			weekStart = addDays(weekStart, 7 * rule.interval);
		}
	} else if (rule.freq === "MONTHLY") {
		for (let i = 0; !done(); i += rule.interval) {
			const y = fy + Math.floor((fm - 1 + i) / 12);
			const m = ((fm - 1 + i) % 12) + 1;
			if (ymd(y, m, 1) > stop) break;
			if (rule.nth) push(nthWeekday(y, m, rule.nth.n, rule.nth.day));
			else {
				const dom = rule.monthDay ?? fd;
				push(dom <= daysInMonth(y, m) ? ymd(y, m, dom) : null);
			}
		}
	} else {
		for (let y = fy; ymd(y, 1, 1) <= stop && !done(); y += rule.interval) {
			push(fd <= daysInMonth(y, fm) ? ymd(y, fm, fd) : null);
		}
	}
	return out;
}

// ─── The "Repeat" choices on the event form ───────────────────────────────

export type RepeatChoice =
	| "none"
	| "daily"
	| "weekdays"
	| "weekly"
	| "biweekly"
	| "monthly_nth"
	| "monthly_day"
	| "yearly"
	| "custom";

export type RepeatForm = {
	repeat: RepeatChoice;
	/** For "custom": weekdays 0–6. */
	days: number[];
	ends: "until" | "count";
	until?: Ymd;
	count?: number;
};

function monthDayLabel(d: Ymd) {
	const { y, m, day } = parts(d);
	return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
}

/** The choices offered for a start date, Google-style. */
export function repeatOptions(
	start: Ymd,
): { value: RepeatChoice; label: string }[] {
	const wd = weekday(start);
	const n = nthOf(start);
	return [
		{ value: "none", label: "Does not repeat" },
		{ value: "daily", label: "Every day" },
		{ value: "weekdays", label: "Every weekday (Monday to Friday)" },
		{ value: "weekly", label: `Every week on ${DAY_NAMES[wd]}` },
		{ value: "biweekly", label: `Every 2 weeks on ${DAY_NAMES[wd]}` },
		{
			value: "monthly_nth",
			label: `Every month on the ${ORDINALS[String(n)]} ${DAY_NAMES[wd]}`,
		},
		{ value: "monthly_day", label: `Every month on day ${parts(start).day}` },
		{ value: "yearly", label: `Every year on ${monthDayLabel(start)}` },
		{ value: "custom", label: "Custom days of the week…" },
	];
}

/** Form choice → rule (null for "does not repeat"). */
export function ruleFromForm(f: RepeatForm, start: Ymd): Rule | null {
	const end = f.ends === "until" ? { until: f.until } : { count: f.count };
	const wd = weekday(start);
	switch (f.repeat) {
		case "none":
			return null;
		case "daily":
			return { freq: "DAILY", interval: 1, ...end };
		case "weekdays":
			return { freq: "WEEKLY", interval: 1, byDays: [1, 2, 3, 4, 5], ...end };
		case "weekly":
			return { freq: "WEEKLY", interval: 1, byDays: [wd], ...end };
		case "biweekly":
			return { freq: "WEEKLY", interval: 2, byDays: [wd], ...end };
		case "monthly_nth":
			return {
				freq: "MONTHLY",
				interval: 1,
				nth: { n: nthOf(start), day: wd },
				...end,
			};
		case "monthly_day":
			return {
				freq: "MONTHLY",
				interval: 1,
				monthDay: parts(start).day,
				...end,
			};
		case "yearly":
			return { freq: "YEARLY", interval: 1, ...end };
		case "custom":
			return {
				freq: "WEEKLY",
				interval: 1,
				byDays: [...new Set(f.days)].sort(),
				...end,
			};
	}
}

/** Rule → form choice, for editing. */
export function formFromRule(r: Rule, start: Ymd): RepeatForm {
	const ends = r.until
		? { ends: "until" as const, until: r.until }
		: { ends: "count" as const, count: r.count };
	const wd = weekday(start);
	let repeat: RepeatChoice = "custom";
	if (r.freq === "DAILY") repeat = "daily";
	else if (r.freq === "YEARLY") repeat = "yearly";
	else if (r.freq === "MONTHLY") repeat = r.nth ? "monthly_nth" : "monthly_day";
	else if (r.byDays?.join() === "1,2,3,4,5") repeat = "weekdays";
	else if (r.byDays?.length === 1 && r.byDays[0] === wd)
		repeat = r.interval === 2 ? "biweekly" : "weekly";
	return { repeat, days: r.byDays ?? [wd], ...ends };
}

/** "Every week on Sunday, until Dec 31, 2027" / "…, 10 times". */
export function describeRule(r: Rule): string {
	let base: string;
	const every = (unit: string) =>
		r.interval > 1 ? `Every ${r.interval} ${unit}s` : `Every ${unit}`;
	if (r.freq === "DAILY") base = every("day");
	else if (r.freq === "YEARLY") base = every("year");
	else if (r.freq === "MONTHLY") {
		base = r.nth
			? `${every("month")} on the ${ORDINALS[String(r.nth.n)]} ${DAY_NAMES[r.nth.day]}`
			: `${every("month")} on day ${r.monthDay}`;
	} else {
		const days = r.byDays ?? [];
		base =
			days.join() === "1,2,3,4,5"
				? "Every weekday"
				: `${every("week")} on ${days.map((d) => DAY_NAMES[d]).join(", ")}`;
	}
	if (r.until) {
		const { y, m, day } = parts(r.until);
		const label = new Date(Date.UTC(y, m - 1, day)).toLocaleDateString(
			"en-US",
			{
				month: "short",
				day: "numeric",
				year: "numeric",
				timeZone: "UTC",
			},
		);
		return `${base}, until ${label}`;
	}
	return `${base}, ${r.count} times`;
}
