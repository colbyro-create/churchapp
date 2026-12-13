// People overview charts (docs/07 § 75): ages by gender (stacked columns)
// and membership types (donut). Plain HTML/SVG; every number is also in
// the legend or a screen-reader table, so nothing is told by color alone.

import { Users } from "lucide-react";
import Link from "next/link";
import type { GenderCounts } from "@/modules/stats/compute";
import {
	arcPath,
	CHART_COLORS,
	CHART_NEUTRAL,
	niceScale,
	type Slice,
} from "../overview-rules";

const GENDERS: { key: keyof GenderCounts; label: string; color: string }[] = [
	{ key: "female", label: "Female", color: CHART_COLORS[0] },
	{ key: "male", label: "Male", color: CHART_COLORS[1] },
	{ key: "unset", label: "Not set", color: CHART_COLORS[2] },
];

function Dot({ color }: { color: string }) {
	return (
		<span
			aria-hidden="true"
			className="inline-block size-3.5 shrink-0 rounded-full"
			style={{ backgroundColor: color }}
		/>
	);
}

export function AgeChart({
	rows,
	totals,
}: {
	rows: ({ key: string; label: string } & GenderCounts)[];
	totals: GenderCounts;
}) {
	const sum = (r: GenderCounts) => r.female + r.male + r.unset;
	const { top, steps } = niceScale(Math.max(0, ...rows.map(sum)));
	return (
		<div className="flex flex-col">
			<div className="flex gap-3 px-5 pt-6 pb-3 sm:px-6">
				{/* y-axis */}
				<div className="relative h-72 w-8 shrink-0 text-muted-foreground text-xs tabular-nums sm:h-80">
					{steps.map((v) => (
						<span
							key={v}
							className="absolute right-0 -translate-y-1/2"
							style={{ bottom: `${(v / top) * 100}%` }}
						>
							{v}
						</span>
					))}
				</div>
				<div className="relative min-w-0 flex-1">
					{/* grid lines */}
					<div
						aria-hidden="true"
						className="absolute inset-x-0 top-0 h-72 sm:h-80"
					>
						{steps.map((v) => (
							<span
								key={v}
								className="absolute inset-x-0 border-border/70 border-t"
								style={{ bottom: `${(v / top) * 100}%` }}
							/>
						))}
					</div>
					<div className="relative flex h-72 items-end justify-around gap-2 sm:h-80">
						{rows.map((r) => {
							const total = sum(r);
							return (
								<div
									key={r.key}
									className="group relative flex h-full w-full max-w-16 flex-col justify-end"
									title={`${r.label}: ${total} (${GENDERS.map((g) => `${g.label} ${r[g.key]}`).join(", ")})`}
								>
									{/* hover / tap readout */}
									<span className="pointer-events-none absolute -top-2 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border bg-popover px-2.5 py-1.5 text-popover-foreground text-sm shadow-md group-hover:block">
										<span className="font-semibold">Ages {r.label}</span> ·{" "}
										{total}
									</span>
									<div
										className="flex flex-col-reverse overflow-hidden rounded-t-[4px]"
										style={{ height: `${(total / top) * 100}%` }}
									>
										{GENDERS.map((g) =>
											r[g.key] > 0 ? (
												<span
													key={g.key}
													className="block shrink-0 border-card border-t-2 first:border-t-0"
													style={{
														height: `${(r[g.key] / total) * 100}%`,
														backgroundColor: g.color,
													}}
												/>
											) : null,
										)}
									</div>
								</div>
							);
						})}
					</div>
					<div className="flex justify-around gap-2 pt-2 text-center text-muted-foreground text-xs sm:text-sm">
						{rows.map((r) => (
							<span key={r.key} className="w-full max-w-16 whitespace-nowrap">
								{r.label}
							</span>
						))}
					</div>
				</div>
			</div>
			<ul className="flex flex-wrap gap-x-8 gap-y-2 border-t px-5 py-4 text-base sm:px-6">
				{GENDERS.map((g) => (
					<li key={g.key} className="flex items-center gap-2">
						<Dot color={g.color} />
						<span>
							{g.label}:{" "}
							<span className="font-semibold tabular-nums">
								{totals[g.key]}
							</span>
						</span>
					</li>
				))}
			</ul>
			<table className="sr-only">
				<caption>People by age group and gender</caption>
				<thead>
					<tr>
						<th>Ages</th>
						{GENDERS.map((g) => (
							<th key={g.key}>{g.label}</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.map((r) => (
						<tr key={r.key}>
							<th>{r.label}</th>
							{GENDERS.map((g) => (
								<td key={g.key}>{r[g.key]}</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

export function StatusDonut({
	slices,
	total,
	hrefFor,
}: {
	slices: Slice[];
	total: number;
	hrefFor: (s: Slice) => string | null;
}) {
	const counted = slices.reduce((n, s) => n + s.count, 0);
	let at = 0;
	const arcs = slices
		.filter((s) => s.count > 0)
		.map((s) => {
			const from = at;
			at += s.count / counted;
			return { s, d: arcPath(from, at, 96, 62, 100) };
		});
	return (
		<div className="flex h-full flex-col">
			<div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 pt-6 pb-4">
				<div className="relative size-52">
					<svg
						viewBox="0 0 200 200"
						className="size-full"
						role="img"
						aria-label={`Membership types, ${total} people`}
					>
						{counted === 0 ? (
							<circle
								cx="100"
								cy="100"
								r="79"
								fill="none"
								stroke={CHART_NEUTRAL}
								strokeOpacity="0.3"
								strokeWidth="34"
							/>
						) : (
							arcs.map(({ s, d }) => (
								<path
									key={s.key}
									d={d}
									fill={s.color}
									className="stroke-card"
									strokeWidth={arcs.length > 1 ? 2 : 0}
								>
									<title>{`${s.label}: ${s.count}`}</title>
								</path>
							))
						)}
					</svg>
					<Users
						aria-hidden="true"
						className="absolute top-1/2 left-1/2 size-12 -translate-x-1/2 -translate-y-1/2 text-muted-foreground"
						strokeWidth={1.5}
					/>
				</div>
				<p className="font-semibold text-xl">
					Total: <span className="tabular-nums">{total.toLocaleString()}</span>
				</p>
			</div>
			<ul className="grid gap-x-6 gap-y-1 border-t px-5 py-4 text-base sm:grid-cols-2 sm:px-6">
				{slices.map((s) => {
					const href = hrefFor(s);
					const body = (
						<>
							<Dot color={s.color} />
							<span className="min-w-0 flex-1 truncate">{s.label}</span>
							<span className="font-semibold tabular-nums">{s.count}</span>
						</>
					);
					return (
						<li key={s.key}>
							{href ? (
								<Link
									href={href}
									className="flex min-h-11 items-center gap-2 rounded-lg text-hc-accent hover:underline"
								>
									{body}
								</Link>
							) : (
								<span className="flex min-h-11 items-center gap-2">{body}</span>
							)}
						</li>
					);
				})}
			</ul>
		</div>
	);
}
