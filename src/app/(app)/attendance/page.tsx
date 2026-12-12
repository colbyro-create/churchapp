// Attendance (docs/07 § 68): the numbers side of Check-ins. Pick a range
// (last 8 weeks … 2 years, or your own dates), group by day / week / month
// / year, pick events. The colored bar chart comes first — tap a bar for
// that week's numbers; the full table is tucked below. CSV or print.

import { ClipboardList, Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { AttendanceChart } from "@/modules/attendance/components/attendance-chart";
import { CheckinsTabs } from "@/modules/attendance/components/checkins-tabs";
import { DownloadButtons } from "@/modules/attendance/components/download-buttons";
import {
	attendanceData,
	churchToday,
	earliestCountedDay,
} from "@/modules/attendance/queries";
import {
	GROUPINGS,
	PRESETS,
	parseReportParams,
	periodLabel,
	type ReportParams,
	trend,
} from "@/modules/attendance/report";
import { fieldCls } from "@/modules/service-planning/components/plan-ui";
import { PrintButton } from "@/modules/service-planning/components/print-button";

export const metadata: Metadata = { title: "Attendance" };
export const dynamic = "force-dynamic";

type SP = {
	range?: string;
	from?: string;
	to?: string;
	group?: string;
	events?: string;
	by?: string;
	value?: string;
};

function toQuery(p: ReportParams): Record<string, string> {
	const q: Record<string, string> = { range: p.preset, group: p.group };
	if (p.preset === "custom") {
		q.from = p.from;
		q.to = p.to;
	}
	if (p.events.length) q.events = p.events.join(",");
	if (p.events.length === 1 && p.mode === "age") q.by = "age";
	if ((p.group === "month" || p.group === "year") && p.value === "total")
		q.value = "total";
	return q;
}

function href(p: ReportParams, change: Partial<Record<string, string | null>>) {
	const q = { ...toQuery(p) } as Record<string, string>;
	for (const [k, v] of Object.entries(change)) {
		if (v === null || v === undefined) delete q[k];
		else q[k] = v;
	}
	if (q.range !== "custom") {
		delete q.from;
		delete q.to;
	}
	return `/attendance?${new URLSearchParams(q).toString()}`;
}

const fmt = (n: number) =>
	Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(1);

function Pill({
	to,
	on,
	children,
}: {
	to: string;
	on: boolean;
	children: React.ReactNode;
}) {
	return (
		<Link
			href={to}
			aria-current={on ? "true" : undefined}
			className={`rounded-full border px-3 py-1 text-sm transition ${
				on
					? "border-foreground bg-foreground font-semibold text-background"
					: "hover:bg-muted"
			}`}
		>
			{children}
		</Link>
	);
}

export default async function AttendancePage({
	searchParams,
}: {
	searchParams: Promise<SP>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "attendance.view")) notFound();
	const sp = await searchParams;
	const [today, earliest] = await Promise.all([
		churchToday(),
		earliestCountedDay(user),
	]);
	const data = await attendanceData(
		user,
		parseReportParams(sp, today, earliest),
	);
	const { params: p, report, series, events } = data;
	const weekly = p.value === "weekly";
	const change = trend(report.rows);
	const selected = new Set(p.events);
	const toggleEvent = (id: string) => {
		const next = selected.has(id)
			? p.events.filter((e) => e !== id)
			: [...p.events, id];
		return href(p, { events: next.length ? next.join(",") : null, by: null });
	};
	const tableRows = [...report.rows].reverse();
	const pickedNames = p.events.length
		? events.filter((e) => selected.has(e.id)).map((e) => e.name)
		: ["All events"];

	return (
		<main className="mx-auto flex w-full max-w-6xl flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<CheckinsTabs active="attendance" />
				<div className="flex flex-wrap gap-2 print:hidden">
					{can(user, "attendance.count", { counterPersonIds: [] }) ? (
						<Button asChild size="sm" variant="outline">
							<Link href="/checkins">
								<ClipboardList className="size-4" aria-hidden="true" />
								Enter counts
							</Link>
						</Button>
					) : null}
					<PrintButton />
				</div>
			</div>

			<header>
				<h1 className="font-extrabold font-heading text-2xl tracking-tight sm:text-3xl">
					Attendance
				</h1>
				<p className="text-muted-foreground text-sm">
					{pickedNames.join(", ")} · {periodLabel(p.from, "day")} –{" "}
					{periodLabel(p.to, "day")}
				</p>
			</header>

			{/* Quick choices: dates, then how to group the bars. */}
			<div className="flex flex-col gap-2 print:hidden">
				<div className="flex flex-wrap gap-1.5">
					{PRESETS.filter((x) => x.value !== "custom").map((x) => (
						<Pill
							key={x.value}
							to={href(p, { range: x.value, group: null })}
							on={p.preset === x.value}
						>
							{x.label}
						</Pill>
					))}
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<span className="mr-1 text-muted-foreground text-sm">Bars by</span>
					{GROUPINGS.map((g) => (
						<Pill
							key={g.value}
							to={href(p, { group: g.value })}
							on={p.group === g.value}
						>
							{g.label}
						</Pill>
					))}
					{p.group === "month" || p.group === "year" ? (
						<span className="flex gap-1.5 sm:ml-2">
							<Pill to={href(p, { value: null })} on={weekly}>
								Weekly average
							</Pill>
							<Pill to={href(p, { value: "total" })} on={!weekly}>
								Total
							</Pill>
						</span>
					) : null}
				</div>
			</div>

			{/* The chart comes first. Tap a bar to see that week's numbers. */}
			<section className="rounded-2xl border bg-card p-4 sm:p-5">
				<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
					<h2 className="font-bold font-heading text-lg">
						{weekly ? "Average per week" : "Attendance"} by{" "}
						{GROUPINGS.find((g) => g.value === p.group)?.label.toLowerCase()}
					</h2>
					{p.events.length === 1 ? (
						<span className="flex gap-1.5 print:hidden">
							<Pill to={href(p, { by: null })} on={p.mode === "group"}>
								Each group
							</Pill>
							<Pill to={href(p, { by: "age" })} on={p.mode === "age"}>
								Adults / youth / kids
							</Pill>
						</span>
					) : null}
				</div>
				{report.sessions ? (
					<AttendanceChart rows={report.rows} series={series} weekly={weekly} />
				) : (
					<p className="py-16 text-center text-muted-foreground text-sm">
						Nothing counted in these dates yet. Ushers enter counts from the
						members app (Serving → Headcounts), or tap “Enter counts”.
					</p>
				)}
			</section>

			<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
				<Tile value={fmt(report.weeklyAverage)} label="Average per week" />
				<Tile value={fmt(report.grandTotal)} label="Total counted" />
				<Tile
					value={report.best ? fmt(report.best.total) : "—"}
					label={
						report.best
							? `Biggest week (${periodLabel(report.best.key, "week").replace("Week of ", "")})`
							: "Biggest week"
					}
				/>
				<Tile
					value={
						change === null
							? "—"
							: `${change > 0 ? "▲" : change < 0 ? "▼" : ""} ${Math.abs(change)}%`
					}
					label="Second half vs first half"
				/>
			</div>

			{/* Which events + your own dates. */}
			<details className="rounded-2xl border bg-card print:hidden">
				<summary className="cursor-pointer p-4 font-semibold text-sm">
					Choose events or your own dates
				</summary>
				<div className="grid gap-4 border-t p-4 sm:grid-cols-2">
					<section>
						<div className="mb-2 flex items-center justify-between">
							<h3 className="font-semibold text-sm">Events</h3>
							{p.events.length ? (
								<Link
									href={href(p, { events: null, by: null })}
									className="text-hc-accent text-sm hover:underline"
								>
									Show all
								</Link>
							) : null}
						</div>
						<div className="flex flex-wrap gap-1.5">
							{events.map((e) => (
								<Pill key={e.id} to={toggleEvent(e.id)} on={selected.has(e.id)}>
									{e.name}
									{e.archived ? " (archived)" : ""}
								</Pill>
							))}
						</div>
						<p className="mt-2 text-muted-foreground text-xs">
							None picked = every event that isn't archived.
						</p>
					</section>
					<form action="/attendance" className="flex flex-col gap-2">
						<h3 className="font-semibold text-sm">Your own dates</h3>
						{Object.entries(toQuery(p))
							.filter(([k]) => !["range", "from", "to"].includes(k))
							.map(([k, v]) => (
								<input key={k} type="hidden" name={k} value={v} />
							))}
						<input type="hidden" name="range" value="custom" />
						<div className="grid grid-cols-2 gap-2">
							<label className="flex flex-col gap-1 text-xs">
								From
								<input
									type="date"
									name="from"
									defaultValue={p.from}
									className={fieldCls}
									required
								/>
							</label>
							<label className="flex flex-col gap-1 text-xs">
								To
								<input
									type="date"
									name="to"
									defaultValue={p.to}
									className={fieldCls}
									required
								/>
							</label>
						</div>
						<Button type="submit" size="sm" variant="outline">
							Use these dates
						</Button>
					</form>
				</div>
			</details>

			{/* The full table, tucked away. */}
			<details className="rounded-2xl border bg-card">
				<summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-4 font-semibold text-sm">
					See every number as a table
					<span className="font-normal text-muted-foreground text-xs">
						Download for Excel below
					</span>
				</summary>
				<div className="border-t p-4">
					<div className="mb-3 flex justify-end print:hidden">
						<DownloadButtons query={toQuery(p)} />
					</div>
					<div className="overflow-x-auto">
						<table className="w-full min-w-max text-sm">
							<thead>
								<tr className="border-b text-left text-muted-foreground text-xs">
									<th className="py-2 pr-3 font-medium">
										{GROUPINGS.find((g) => g.value === p.group)?.label}
									</th>
									{series.map((s) => (
										<th
											key={s.key}
											className="px-2 py-2 text-right font-medium"
										>
											<span className="inline-flex items-center gap-1.5">
												<span
													className="size-2.5 rounded-sm"
													style={{ background: `var(--viz-${s.color})` }}
													aria-hidden="true"
												/>
												{s.label}
											</span>
										</th>
									))}
									<th className="px-2 py-2 text-right font-semibold text-foreground">
										{weekly ? "Avg / week" : "Total"}
									</th>
									<th className="py-2 pl-2 text-right font-medium">Sessions</th>
								</tr>
							</thead>
							<tbody>
								{tableRows.map((r) => (
									<tr key={r.key} className="border-b last:border-0">
										<td className="py-2 pr-3">{r.label}</td>
										{series.map((s) => (
											<td
												key={s.key}
												className="px-2 py-2 text-right tabular-nums"
											>
												{r.sessions ? fmt(r.values[s.key] ?? 0) : "—"}
											</td>
										))}
										<td className="px-2 py-2 text-right font-semibold tabular-nums">
											{r.sessions ? fmt(r.total) : "—"}
										</td>
										<td className="py-2 pl-2 text-right text-muted-foreground tabular-nums">
											{r.sessions}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
			</details>
			<p className="hidden items-center gap-2 text-muted-foreground text-xs print:flex">
				<Printer className="size-3" aria-hidden="true" />
				Heart City Church · printed {periodLabel(today, "day")}
			</p>
		</main>
	);
}

function Tile({ value, label }: { value: string; label: string }) {
	return (
		<div className="rounded-2xl border bg-card p-4">
			<p className="font-extrabold font-heading text-2xl tabular-nums sm:text-3xl">
				{value}
			</p>
			<p className="text-muted-foreground text-xs">{label}</p>
		</div>
	);
}
