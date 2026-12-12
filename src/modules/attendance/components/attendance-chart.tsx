"use client";
// Stacked bar chart for attendance (docs/07 §§ 68, 71). One bar per period,
// one colored piece per group, 2px gaps between pieces, rounded tops, light
// gridlines, totals on top when there's room. Tap (or hover) a bar to see
// that week's numbers as colored bars in the panel below.

import { useState } from "react";
import { axisTicks, type ReportRow, type Series } from "../report";

const fmt = (n: number) =>
	Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(1);

export function AttendanceChart({
	rows,
	series,
	weekly,
}: {
	rows: ReportRow[];
	series: Series[];
	/** Values are weekly averages (label the panel that way). */
	weekly: boolean;
}) {
	const lastWithData = (() => {
		for (let i = rows.length - 1; i >= 0; i--) if (rows[i].sessions) return i;
		return -1;
	})();
	const [picked, setPicked] = useState<number | null>(null);
	const [hover, setHover] = useState<number | null>(null);
	const shown = hover ?? picked ?? lastWithData;
	const max = Math.max(0, ...rows.map((r) => r.total));
	const ticks = axisTicks(max);
	const top = ticks[ticks.length - 1] || 1;
	const every = Math.max(1, Math.ceil(rows.length / 12));
	const row = shown >= 0 ? rows[shown] : null;
	// Totals on top of the bars when there's room for them.
	const labels = rows.length <= 16;

	if (!rows.length) {
		return (
			<p className="py-10 text-center text-muted-foreground text-sm">
				No dates in this range.
			</p>
		);
	}

	return (
		<div className="flex flex-col gap-3">
			{series.length > 1 ? (
				<ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
					{series.map((s) => (
						<li key={s.key} className="flex items-center gap-1.5">
							<span
								className="size-3 rounded-sm"
								style={{ background: `var(--viz-${s.color})` }}
								aria-hidden="true"
							/>
							{s.label}
						</li>
					))}
				</ul>
			) : null}
			<div className="mt-5 flex gap-2">
				{/* Y axis */}
				<div className="relative h-64 w-8 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums sm:h-80">
					{ticks.map((t) => (
						<span
							key={t}
							className="-translate-y-1/2 absolute right-0"
							style={{ bottom: `${(t / top) * 100}%` }}
						>
							{fmt(t)}
						</span>
					))}
				</div>
				<div className="min-w-0 flex-1">
					<div className="relative h-64 sm:h-80">
						{ticks.map((t) => (
							<span
								key={t}
								className={`absolute inset-x-0 border-t ${t === 0 ? "border-foreground/30" : "border-border/60"}`}
								style={{ bottom: `${(t / top) * 100}%` }}
								aria-hidden="true"
							/>
						))}
						<div className="absolute inset-0 flex items-end">
							{rows.map((r, i) => {
								const active = i === shown;
								return (
									<button
										key={r.key}
										type="button"
										className={`flex h-full min-w-0 flex-1 items-end justify-center px-[1px] outline-none ${active ? "bg-muted/60" : ""} focus-visible:bg-muted`}
										onMouseEnter={() => setHover(i)}
										onMouseLeave={() => setHover(null)}
										onFocus={() => setHover(i)}
										onBlur={() => setHover(null)}
										onClick={() => setPicked(i)}
										aria-label={`${r.label}: ${r.sessions ? fmt(r.total) : "no count"}`}
									>
										<span
											className="relative flex w-full max-w-9 flex-col-reverse gap-[2px] rounded-t"
											style={{ height: `${(r.total / top) * 100}%` }}
										>
											{labels && r.sessions ? (
												<span
													className={`-top-5 absolute inset-x-[-8px] text-center text-[11px] tabular-nums ${active ? "font-bold text-foreground" : "text-muted-foreground"}`}
													aria-hidden="true"
												>
													{fmt(Math.round(r.total))}
												</span>
											) : null}
											{series.map((s) => {
												const v = r.values[s.key] ?? 0;
												if (!v) return null;
												return (
													<span
														key={s.key}
														className="block w-full shrink-0 first:rounded-b-none last:rounded-t"
														style={{
															flexGrow: v,
															flexBasis: 0,
															minHeight: 1,
															background: `var(--viz-${s.color})`,
														}}
													/>
												);
											})}
										</span>
									</button>
								);
							})}
						</div>
					</div>
					<div className="mt-1 flex text-[11px] text-muted-foreground">
						{rows.map((r, i) => (
							<span
								key={r.key}
								className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center"
							>
								{i % every === 0 ? r.short : ""}
							</span>
						))}
					</div>
				</div>
			</div>
			<p className="text-muted-foreground text-xs print:hidden">
				Tap a bar to see its numbers.
			</p>
			<div className="rounded-xl border bg-muted/30 p-4" aria-live="polite">
				{row ? (
					<>
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<p className="font-bold font-heading text-base">{row.label}</p>
							<p className="text-muted-foreground text-sm">
								{row.sessions
									? `${row.sessions} ${row.sessions === 1 ? "service" : "services"} counted`
									: "Nothing counted"}
							</p>
						</div>
						{row.sessions ? (
							<>
								<p className="mt-1 font-extrabold font-heading text-3xl tabular-nums">
									{fmt(row.total)}
									<span className="ml-2 font-normal font-sans text-muted-foreground text-sm">
										{weekly ? "average per week" : "total"}
									</span>
								</p>
								<ul className="mt-3 flex flex-col gap-2">
									{series.map((s) => {
										const v = row.values[s.key] ?? 0;
										const most = Math.max(
											1,
											...series.map((x) => row.values[x.key] ?? 0),
										);
										return (
											<li
												key={s.key}
												className="grid grid-cols-[7rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-sm"
											>
												<span className="truncate">{s.label}</span>
												<span className="h-4 overflow-hidden rounded-r bg-muted">
													<span
														className="block h-full rounded-r"
														style={{
															width: `${(v / most) * 100}%`,
															background: `var(--viz-${s.color})`,
														}}
													/>
												</span>
												<span className="text-right font-semibold tabular-nums">
													{fmt(v)}
												</span>
											</li>
										);
									})}
								</ul>
							</>
						) : null}
					</>
				) : (
					<p className="text-muted-foreground text-sm">Nothing counted yet.</p>
				)}
			</div>
		</div>
	);
}
