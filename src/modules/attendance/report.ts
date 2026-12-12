// Attendance report math (docs/07 § 68). Pure: no database, no clock.
// Dates are church-time day keys ("YYYY-MM-DD"); weeks start on Sunday.

export type Grouping = "day" | "week" | "month" | "year";
export type RangePreset =
	| "7d"
	| "30d"
	| "8w"
	| "month"
	| "6m"
	| "ytd"
	| "1y"
	| "2y"
	| "all"
	| "custom";
/** Color the chart by each headcount group, or by age (adults, kids…). */
export type SeriesMode = "group" | "age";
export type ValueMode = "total" | "weekly";

export const GROUPINGS: { value: Grouping; label: string }[] = [
	{ value: "day", label: "Day" },
	{ value: "week", label: "Week" },
	{ value: "month", label: "Month" },
	{ value: "year", label: "Year" },
];

export const PRESETS: { value: RangePreset; label: string }[] = [
	{ value: "7d", label: "Last 7 days" },
	{ value: "30d", label: "Last 30 days" },
	{ value: "8w", label: "Last 8 weeks" },
	{ value: "month", label: "This month" },
	{ value: "6m", label: "Last 6 months" },
	{ value: "ytd", label: "This year" },
	{ value: "1y", label: "Last 12 months" },
	{ value: "2y", label: "Last 2 years" },
	{ value: "all", label: "All time" },
	{ value: "custom", label: "Custom dates" },
];

export const AGE_GROUPS = [
	{ key: "adults", label: "Adults", color: 1 },
	{ key: "youth", label: "Youth", color: 2 },
	{ key: "kids", label: "Kids", color: 3 },
	{ key: "volunteers", label: "Volunteers", color: 4 },
	{ key: "other", label: "Other", color: 5 },
] as const;
export type AgeGroupKey = (typeof AGE_GROUPS)[number]["key"];

export const AGE_GROUP_LABEL: Record<AgeGroupKey, string> = Object.fromEntries(
	AGE_GROUPS.map((g) => [g.key, g.label]),
) as Record<AgeGroupKey, string>;

/** Number of chart color slots (see `--viz-1` … `--viz-8` in globals.css). */
export const COLOR_SLOTS = 8;
export const COLOR_NAMES = [
	"Blue",
	"Orange",
	"Aqua",
	"Yellow",
	"Pink",
	"Green",
	"Violet",
	"Red",
] as const;

export function clampColor(n: number): number {
	return Number.isInteger(n) && n >= 1 && n <= COLOR_SLOTS ? n : 1;
}

// ─── Day keys ───────────────────────────────────────────────────────────────

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDayKey(s: unknown): s is string {
	if (typeof s !== "string" || !DAY_RE.test(s)) return false;
	const d = new Date(`${s}T00:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function toUtc(key: string): Date {
	return new Date(`${key}T00:00:00Z`);
}

function fromUtc(d: Date): string {
	return d.toISOString().slice(0, 10);
}

export function addDays(key: string, days: number): string {
	const d = toUtc(key);
	d.setUTCDate(d.getUTCDate() + days);
	return fromUtc(d);
}

function addMonths(key: string, months: number): string {
	const [y, m, day] = key.split("-").map(Number);
	const target = new Date(Date.UTC(y, m - 1 + months, 1));
	const last = new Date(
		Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
	).getUTCDate();
	target.setUTCDate(Math.min(day, last));
	return fromUtc(target);
}

/** The Sunday on or before this day. */
export function weekStart(key: string): string {
	return addDays(key, -toUtc(key).getUTCDay());
}

// ─── Range + grouping from the address bar ──────────────────────────────────

export type ReportParams = {
	preset: RangePreset;
	from: string;
	to: string;
	group: Grouping;
	/** Check-in event ids; empty = every event. */
	events: string[];
	mode: SeriesMode;
	value: ValueMode;
	/** Headcount group ids to count; null = every group. */
	groups: string[] | null;
};

type RawParams = {
	groups?: string;
	range?: string;
	from?: string;
	to?: string;
	group?: string;
	events?: string;
	by?: string;
	value?: string;
};

const PRESET_SET = new Set(PRESETS.map((p) => p.value));
const GROUP_SET = new Set(GROUPINGS.map((g) => g.value));

/** Range for a preset ending today. "all" starts at `earliest` (or 2 years back). */
export function presetRange(
	preset: Exclude<RangePreset, "custom">,
	today: string,
	earliest?: string | null,
): { from: string; to: string } {
	switch (preset) {
		case "7d":
			return { from: addDays(today, -6), to: today };
		case "30d":
			return { from: addDays(today, -29), to: today };
		case "month":
			return { from: `${today.slice(0, 7)}-01`, to: today };
		case "8w":
			return { from: addDays(weekStart(today), -7 * 7), to: today };
		case "6m":
			return { from: addMonths(today, -6), to: today };
		case "1y":
			return { from: addMonths(today, -12), to: today };
		case "2y":
			return { from: addMonths(today, -24), to: today };
		case "ytd":
			return { from: `${today.slice(0, 4)}-01-01`, to: today };
		case "all":
			return {
				from: earliest && earliest < today ? earliest : addMonths(today, -24),
				to: today,
			};
	}
}

/** Longest range we'll draw (keeps day/week charts sane). */
export const MAX_RANGE_DAYS = 366 * 10;

export function parseReportParams(
	raw: RawParams,
	today: string,
	earliest?: string | null,
): ReportParams {
	let preset: RangePreset = PRESET_SET.has(raw.range as RangePreset)
		? (raw.range as RangePreset)
		: "6m";
	let from: string;
	let to: string;
	if (preset === "custom" && isDayKey(raw.from) && isDayKey(raw.to)) {
		[from, to] = raw.from <= raw.to ? [raw.from, raw.to] : [raw.to, raw.from];
		if (daysBetween(from, to) > MAX_RANGE_DAYS)
			from = addDays(to, -MAX_RANGE_DAYS);
	} else {
		if (preset === "custom") preset = "6m";
		({ from, to } = presetRange(preset, today, earliest));
	}
	const span = daysBetween(from, to);
	const defaultGroup: Grouping =
		span > 400 ? "month" : span <= 31 ? "day" : "week";
	const group = GROUP_SET.has(raw.group as Grouping)
		? (raw.group as Grouping)
		: defaultGroup;
	const events = (raw.events ?? "")
		.split(",")
		.map((s) => s.trim())
		.filter((s) => /^[\w-]{1,40}$/.test(s))
		.slice(0, 20);
	// "By group" only makes sense for one event (colors are per event).
	const mode: SeriesMode =
		events.length === 1 && raw.by !== "age" ? "group" : "age";
	const value: ValueMode =
		(group === "month" || group === "year") && raw.value !== "total"
			? "weekly"
			: "total";
	// "none" = every group cleared; missing = every group.
	const groups =
		raw.groups === undefined || raw.groups === ""
			? null
			: raw.groups
					.split(",")
					.map((s) => s.trim())
					.filter((s) => /^[\w-]{1,40}$/.test(s) && s !== "none")
					.slice(0, 60);
	return { preset, from, to, group, events, mode, value, groups };
}

export function daysBetween(from: string, to: string): number {
	return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

// ─── Periods ────────────────────────────────────────────────────────────────

export function periodKey(day: string, group: Grouping): string {
	switch (group) {
		case "day":
			return day;
		case "week":
			return weekStart(day);
		case "month":
			return day.slice(0, 7);
		case "year":
			return day.slice(0, 4);
	}
}

const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

/** "Dec 6, 2026" / "Week of Dec 6, 2026" / "Dec 2026" / "2026". */
export function periodLabel(key: string, group: Grouping): string {
	if (group === "year") return key;
	const [y, m, d] = key.split("-").map(Number);
	if (group === "month") return `${MONTHS[m - 1]} ${y}`;
	const day = `${MONTHS[m - 1]} ${d}, ${y}`;
	return group === "week" ? `Week of ${day}` : day;
}

/** Short label under a bar: "12/6", "Dec '26", "2026". */
export function periodShortLabel(key: string, group: Grouping): string {
	if (group === "year") return key;
	const [y, m, d] = key.split("-").map(Number);
	if (group === "month") return `${MONTHS[m - 1]} '${String(y).slice(2)}`;
	return `${m}/${d}`;
}

/**
 * Every period from `from` to `to`, oldest first, so gaps show as gaps.
 * Days are only listed when something happened (`days`) — a year of empty
 * days is noise.
 */
export function periodKeys(
	from: string,
	to: string,
	group: Grouping,
	days: ReadonlyArray<string> = [],
): string[] {
	if (group === "day") {
		return [...new Set(days.filter((d) => d >= from && d <= to))].sort();
	}
	const out: string[] = [];
	let cursor = periodKey(from, group);
	const last = periodKey(to, group);
	for (let i = 0; i < 2000 && cursor <= last; i++) {
		out.push(cursor);
		if (group === "week") cursor = addDays(cursor, 7);
		else if (group === "month")
			cursor = addMonths(`${cursor}-01`, 1).slice(0, 7);
		else cursor = String(Number(cursor) + 1);
	}
	return out;
}

// ─── Building the report ────────────────────────────────────────────────────

export type Series = { key: string; label: string; color: number };

/** One counted session: its church day and counts per series key. */
export type SessionCounts = {
	day: string;
	counts: Record<string, number>;
};

export type ReportRow = {
	key: string;
	label: string;
	short: string;
	/** Sessions with any counts in this period. */
	sessions: number;
	/** Distinct weeks with counts (the divisor for "weekly average"). */
	weeks: number;
	/** Shown values per series (totals, or weekly averages). */
	values: Record<string, number>;
	total: number;
	/** Everything counted in the period (never averaged). */
	sum: number;
};

export type Report = {
	rows: ReportRow[];
	/** Sum over every series and session. */
	grandTotal: number;
	/** Grand total ÷ distinct weeks with counts (0 when none). */
	weeklyAverage: number;
	/** Largest stacked bar (for the chart's scale). */
	max: number;
	sessions: number;
	/** The busiest week: { key, total } (by total). */
	best: { key: string; total: number } | null;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function buildReport(
	sessions: ReadonlyArray<SessionCounts>,
	series: ReadonlyArray<Series>,
	params: Pick<ReportParams, "from" | "to" | "group" | "value">,
): Report {
	const inRange = sessions.filter(
		(s) => s.day >= params.from && s.day <= params.to,
	);
	const keys = periodKeys(
		params.from,
		params.to,
		params.group,
		inRange.map((s) => s.day),
	);
	type Acc = {
		sessions: number;
		weeks: Set<string>;
		sums: Record<string, number>;
	};
	const acc = new Map<string, Acc>(
		keys.map((k) => [k, { sessions: 0, weeks: new Set(), sums: {} }]),
	);
	const weekTotals = new Map<string, number>();
	let grandTotal = 0;
	for (const s of inRange) {
		const a = acc.get(periodKey(s.day, params.group));
		if (!a) continue;
		let sessionTotal = 0;
		for (const sr of series) {
			const n = s.counts[sr.key] ?? 0;
			a.sums[sr.key] = (a.sums[sr.key] ?? 0) + n;
			sessionTotal += n;
		}
		a.sessions += 1;
		const wk = weekStart(s.day);
		a.weeks.add(wk);
		weekTotals.set(wk, (weekTotals.get(wk) ?? 0) + sessionTotal);
		grandTotal += sessionTotal;
	}
	const rows: ReportRow[] = keys.map((k) => {
		const a = acc.get(k) as Acc;
		const divisor = params.value === "weekly" ? Math.max(a.weeks.size, 1) : 1;
		const values: Record<string, number> = {};
		let total = 0;
		for (const sr of series) {
			const v = round1((a.sums[sr.key] ?? 0) / divisor);
			values[sr.key] = v;
			total += a.sums[sr.key] ?? 0;
		}
		return {
			key: k,
			label: periodLabel(k, params.group),
			short: periodShortLabel(k, params.group),
			sessions: a.sessions,
			weeks: a.weeks.size,
			values,
			total: round1(total / divisor),
			sum: total,
		};
	});
	let best: Report["best"] = null;
	for (const [key, total] of weekTotals) {
		if (!best || total > best.total) best = { key, total };
	}
	return {
		rows,
		grandTotal,
		weeklyAverage: weekTotals.size ? round1(grandTotal / weekTotals.size) : 0,
		max: Math.max(0, ...rows.map((r) => r.total)),
		sessions: inRange.length,
		best,
	};
}

/** Percent change from the first half of the range to the second (null if no data). */
export function trend(rows: ReadonlyArray<ReportRow>): number | null {
	const withData = rows.filter((r) => r.sessions > 0);
	if (withData.length < 2) return null;
	const half = Math.floor(withData.length / 2);
	const avg = (rs: ReadonlyArray<ReportRow>) =>
		rs.reduce((n, r) => n + r.sum / Math.max(r.weeks, 1), 0) / rs.length;
	const before = avg(withData.slice(0, half));
	const after = avg(withData.slice(withData.length - half));
	if (before === 0) return null;
	return Math.round(((after - before) / before) * 100);
}

/** Nice round gridline steps for a 0…max axis (about 4 lines). */
export function axisTicks(max: number): number[] {
	if (max <= 0) return [0, 5, 10];
	const rough = max / 4;
	const pow = 10 ** Math.floor(Math.log10(rough));
	const step =
		[1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? pow * 10;
	const top = Math.ceil(max / step) * step;
	const out: number[] = [];
	for (let v = 0; v <= top + step / 2; v += step)
		out.push(Math.round(v * 10) / 10);
	return out;
}

// ─── Table → CSV rows ───────────────────────────────────────────────────────

export function reportCsvRows(
	report: Report,
	series: ReadonlyArray<Series>,
	value: ValueMode,
): string[][] {
	const head = [
		"Period",
		...series.map((s) => s.label),
		value === "weekly" ? "Total (weekly average)" : "Total",
		"Sessions",
	];
	return [
		head,
		...report.rows.map((r) => [
			r.label,
			...series.map((s) => (r.sessions ? String(r.values[s.key] ?? 0) : "")),
			r.sessions ? String(r.total) : "",
			String(r.sessions),
		]),
	];
}
