"use client";
// Stacked bar chart for attendance (docs/07 § 68). One bar per period, one
// colored piece per group, 2px gaps between pieces, rounded tops, light
// gridlines. Hover or tap a bar to see its numbers in the panel below.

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
			<div className="mt-2 flex gap-2">
				{/* Y axis */}
				<div className="relative h-56 w-8 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums sm:h-72">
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
					<div className="relative h-56 sm:h-72">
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
											className="flex w-full max-w-7 flex-col-reverse gap-[2px] overflow-hidden rounded-t"
											style={{ height: `${(r.total / top) * 100}%` }}
										>
											{series.map((s) => {
												const v = r.values[s.key] ?? 0;
												if (!v) return null;
												return (
													<span
														key={s.key}
														className="block w-full shrink-0"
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
			<div className="min-h-16 rounded-xl border bg-muted/30 p-3 text-sm">
				{row ? (
					<>
						<p className="font-semibold">
							{row.label}
							<span className="font-normal text-muted-foreground">
								{" "}
								·{" "}
								{row.sessions
									? `${row.sessions} ${row.sessions === 1 ? "session" : "sessions"}`
									: "nothing counted"}
							</span>
						</p>
						{row.sessions ? (
							<ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
								{series.map((s) => (
									<li key={s.key} className="flex items-center gap-1.5">
										<span
											className="size-2.5 rounded-sm"
											style={{ background: `var(--viz-${s.color})` }}
											aria-hidden="true"
										/>
										{s.label}{" "}
										<span className="font-semibold tabular-nums">
											{fmt(row.values[s.key] ?? 0)}
										</span>
									</li>
								))}
								<li className="font-semibold">
									{weekly ? "Weekly average" : "Total"}{" "}
									<span className="tabular-nums">{fmt(row.total)}</span>
								</li>
							</ul>
						) : null}
					</>
				) : (
					<p className="text-muted-foreground">Nothing counted yet.</p>
				)}
			</div>
		</div>
	);
}
