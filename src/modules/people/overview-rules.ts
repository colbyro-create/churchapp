// Pure helpers for the People overview (docs/07 § 75). No I/O; unit-tested.

/** Chart colors, checked for color-blind separation (teal, gold, plum, coral). */
export const CHART_COLORS = ["#0197B2", "#E0A023", "#8A5A9E", "#F26B4F"];
/** "No status" / "Not set" / anything past the fourth color. */
export const CHART_NEUTRAL = "#9CA3AF";

/** "just now", "5 minutes ago", "about 8 hours ago", "3 days ago", "2 months ago". */
export function timeAgo(then: Date, now: Date): string {
	const s = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
	const m = Math.round(s / 60);
	const h = Math.round(s / 3600);
	const d = Math.round(s / 86400);
	if (s < 60) return "just now";
	if (m < 60) return m === 1 ? "1 minute ago" : `${m} minutes ago`;
	if (h < 24) return h === 1 ? "about 1 hour ago" : `about ${h} hours ago`;
	if (d < 30) return d === 1 ? "1 day ago" : `${d} days ago`;
	const mo = Math.round(d / 30);
	if (mo < 12) return mo === 1 ? "1 month ago" : `${mo} months ago`;
	const y = Math.round(d / 365);
	return y <= 1 ? "1 year ago" : `${y} years ago`;
}

/** A tidy top for a chart's y-axis and its tick values (0 … top). */
export function niceScale(
	max: number,
	ticks = 5,
): { top: number; steps: number[] } {
	if (max <= 0) return { top: 5, steps: [0, 1, 2, 3, 4, 5] };
	const raw = max / ticks;
	const mag = 10 ** Math.floor(Math.log10(raw));
	const step =
		[1, 2, 2.5, 5, 10].map((f) => f * mag).find((x) => x >= raw) ?? 10 * mag;
	const whole = Math.max(1, Math.round(step));
	const top = Math.ceil(max / whole) * whole;
	const steps: number[] = [];
	for (let v = 0; v <= top; v += whole) steps.push(v);
	return { top, steps };
}

export type Slice = {
	key: string;
	label: string;
	count: number;
	color: string;
};

/**
 * Membership slices for the donut: the first four statuses get the chart
 * colors in order (a status keeps its color whatever the counts); extra
 * statuses fold into "Other"; "No status" is gray. Zero slices are kept
 * for the legend.
 */
export function statusSlices(
	byStatus: { key: string; label: string; count: number }[],
): Slice[] {
	const named = byStatus.filter((b) => b.key !== "none");
	const none = byStatus.find((b) => b.key === "none");
	const out: Slice[] = named.slice(0, CHART_COLORS.length).map((b, i) => ({
		...b,
		color: CHART_COLORS[i],
	}));
	const rest = named.slice(CHART_COLORS.length);
	const extra = rest.reduce((n, b) => n + b.count, 0) + (none?.count ?? 0);
	if (rest.length > 0 || none)
		out.push({
			key: "other",
			label: rest.length > 0 ? "Other / no status" : "No status",
			count: extra,
			color: CHART_NEUTRAL,
		});
	return out;
}

/** SVG arc path for one donut slice (angles in turns, 0 = top, clockwise). */
export function arcPath(
	from: number,
	to: number,
	r: number,
	inner: number,
	c = r,
): string {
	const pt = (t: number, rad: number) => {
		const a = 2 * Math.PI * t - Math.PI / 2;
		return `${(c + rad * Math.cos(a)).toFixed(2)} ${(c + rad * Math.sin(a)).toFixed(2)}`;
	};
	const span = Math.min(to - from, 0.9999);
	const end = from + span;
	const large = span > 0.5 ? 1 : 0;
	return [
		`M ${pt(from, r)}`,
		`A ${r} ${r} 0 ${large} 1 ${pt(end, r)}`,
		`L ${pt(end, inner)}`,
		`A ${inner} ${inner} 0 ${large} 0 ${pt(from, inner)}`,
		"Z",
	].join(" ");
}
