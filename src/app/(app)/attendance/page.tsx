// Attendance (docs/07 §§ 68, 71, 72), laid out like Planning Center's:
// a date drop-down + Day/Week/Month/Year on top, filters on the left
// (events to chart, headcount groups), and the colored bar chart on the
// right (folded above the chart on a phone). Tap a bar for that week's numbers; the full table is folded below.

import { Check, ClipboardList, Printer, SlidersHorizontal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { AttendanceChart } from "@/modules/attendance/components/attendance-chart";
import { CheckinsTabs } from "@/modules/attendance/components/checkins-tabs";
import { DownloadButtons } from "@/modules/attendance/components/download-buttons";
import { RangeSelect } from "@/modules/attendance/components/range-select";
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
	groups?: string;
	archived?: string;
};

function toQuery(p: ReportParams, archived: boolean): Record<string, string> {
	const q: Record<string, string> = { range: p.preset, group: p.group };
	if (p.preset === "custom") {
		q.from = p.from;
		q.to = p.to;
	}
	if (p.events.length) q.events = p.events.join(",");
	if (p.events.length === 1 && p.mode === "age") q.by = "age";
	if ((p.group === "month" || p.group === "year") && p.value === "total")
		q.value = "total";
	if (p.groups !== null)
		q.groups = p.groups.length ? p.groups.join(",") : "none";
	if (archived) q.archived = "1";
	return q;
}

const fmt = (n: number) =>
	Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(1);

function Segment({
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
			className={`px-3 py-2 text-sm transition first:rounded-l-xl last:rounded-r-xl ${
				on ? "bg-foreground font-semibold text-background" : "hover:bg-muted"
			}`}
		>
			{children}
		</Link>
	);
}

function CheckRow({
	to,
	on,
	color,
	children,
}: {
	to: string;
	on: boolean;
	color?: number;
	children: React.ReactNode;
}) {
	return (
		<Link
			href={to}
			role="checkbox"
			aria-checked={on}
			className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted"
		>
			<span
				className={`flex size-5 shrink-0 items-center justify-center rounded-md border ${on ? "border-hc-teal bg-hc-teal text-hc-deep" : "bg-background"}`}
				aria-hidden="true"
			>
				{on ? <Check className="size-3.5" strokeWidth={3} /> : null}
			</span>
			{color ? (
				<span
					className="size-3 shrink-0 rounded-sm"
					style={{ background: `var(--viz-${color})` }}
					aria-hidden="true"
				/>
			) : null}
			<span className="min-w-0 flex-1 truncate">{children}</span>
		</Link>
	);
}

function PanelHead({
	title,
	children,
}: {
	title: string;
	children?: React.ReactNode;
}) {
	return (
		<div className="mb-1 flex flex-wrap items-center justify-between gap-x-2">
			<h2 className="font-bold text-sm">{title}</h2>
			<div className="flex gap-3 whitespace-nowrap text-sm">{children}</div>
		</div>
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
	const archived = sp.archived === "1";
	const [today, earliest] = await Promise.all([
		churchToday(),
		earliestCountedDay(user),
	]);
	const data = await attendanceData(
		user,
		parseReportParams(sp, today, earliest),
	);
	const { params: p, report, series, events, groupChoices } = data;
	const weekly = p.value === "weekly";
	const change = trend(report.rows);
	const selected = new Set(p.events);

	const href = (change: Partial<Record<string, string | null>>) => {
		const q = { ...toQuery(p, archived) } as Record<string, string>;
		for (const [k, v] of Object.entries(change)) {
			if (v === null || v === undefined) delete q[k];
			else q[k] = v;
		}
		if (q.range !== "custom") {
			delete q.from;
			delete q.to;
		}
		return `/attendance?${new URLSearchParams(q).toString()}`;
	};
	// Changing the events resets the group filter (groups belong to events).
	const toggleEvent = (id: string) => {
		const next = selected.has(id)
			? p.events.filter((e) => e !== id)
			: [...p.events, id];
		return href({
			events: next.length ? next.join(",") : null,
			by: null,
			groups: null,
		});
	};
	const groupOn = (id: string) => p.groups === null || p.groups.includes(id);
	const toggleGroup = (id: string) => {
		const all = groupChoices.map((g) => g.id);
		const now = p.groups ?? all;
		const next = now.includes(id) ? now.filter((g) => g !== id) : [...now, id];
		const everything = all.every((g) => next.includes(g));
		return href({
			groups: everything ? null : next.length ? next.join(",") : "none",
		});
	};
	const severalEvents = new Set(groupChoices.map((g) => g.eventName)).size > 1;
	const shownEvents = events.filter((e) => archived || !e.archived);
	const pickedNames = p.events.length
		? events.filter((e) => selected.has(e.id)).map((e) => e.name)
		: ["All events"];
	const groupsOn = groupChoices.filter((g) => groupOn(g.id)).length;
	const filterSummary = `${pickedNames.join(", ")} · ${
		groupsOn === groupChoices.length
			? "all groups"
			: `${groupsOn} of ${groupChoices.length} groups`
	}`;
	const tableRows = [...report.rows].reverse();
	const groupingLabel = GROUPINGS.find((g) => g.value === p.group)?.label;

	const rangeOptions = PRESETS.map((x) => ({
		value: x.value,
		label: x.label,
		href:
			x.value === "custom"
				? href({ range: "custom", from: p.from, to: p.to })
				: href({ range: x.value, group: null }),
	}));

	const filters = (
		<>
			<section className="rounded-2xl border bg-card p-4">
				<PanelHead title="Events">
					{p.events.length ? (
						<Link
							href={href({ events: null, by: null, groups: null })}
							className="text-hc-accent hover:underline"
						>
							All events
						</Link>
					) : null}
				</PanelHead>
				<div className="flex flex-col">
					{shownEvents.map((e) => (
						<CheckRow key={e.id} to={toggleEvent(e.id)} on={selected.has(e.id)}>
							{e.name}
							{e.archived ? (
								<span className="text-muted-foreground"> (archived)</span>
							) : null}
						</CheckRow>
					))}
				</div>
				<p className="mt-1 text-muted-foreground text-xs">
					{p.events.length
						? "Tick more to add them to the chart."
						: "None ticked = every event."}
				</p>
				{events.some((e) => e.archived) ? (
					<Link
						href={href({ archived: archived ? null : "1" })}
						className={`${pillLink} mt-2`}
					>
						{archived ? "Hide archived events" : "Include archived events"}
					</Link>
				) : null}
			</section>

			{groupChoices.length ? (
				<section className="rounded-2xl border bg-card p-4">
					<PanelHead title="Headcounts">
						<Link
							href={href({ groups: null })}
							className={
								p.groups === null
									? "pointer-events-none inline-flex min-h-11 items-center px-2 text-muted-foreground"
									: "inline-flex min-h-11 items-center px-2 text-hc-accent hover:underline"
							}
						>
							Select all
						</Link>
						<Link
							href={href({ groups: "none" })}
							className="inline-flex min-h-11 items-center px-2 text-hc-accent hover:underline"
						>
							Clear all
						</Link>
					</PanelHead>
					<div className="flex flex-col">
						{groupChoices.map((g) => (
							<CheckRow
								key={g.id}
								to={toggleGroup(g.id)}
								on={groupOn(g.id)}
								color={p.mode === "group" ? g.color : undefined}
							>
								{g.name}
								{severalEvents ? (
									<span className="text-muted-foreground">
										{" "}
										· {g.eventName}
									</span>
								) : null}
							</CheckRow>
						))}
					</div>
				</section>
			) : null}

			{p.events.length === 1 ? (
				<section className="rounded-2xl border bg-card p-4">
					<PanelHead title="Colors" />
					<div className="flex flex-col">
						<CheckRow to={href({ by: null })} on={p.mode === "group"}>
							A color for each group
						</CheckRow>
						<CheckRow to={href({ by: "age" })} on={p.mode === "age"}>
							Adults / youth / kids
						</CheckRow>
					</div>
				</section>
			) : null}
		</>
	);
	return (
		<main className="flex w-full flex-col gap-4">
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

			<header className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="font-extrabold font-heading text-2xl tracking-tight sm:text-3xl">
						Attendance
					</h1>
					<p className="text-muted-foreground text-sm">
						{pickedNames.join(", ")} · {periodLabel(p.from, "day")} –{" "}
						{periodLabel(p.to, "day")}
					</p>
				</div>
			</header>

			{/* Top bar: dates drop-down + bars by day / week / month / year. */}
			<div className="flex flex-wrap items-center gap-2 print:hidden">
				<RangeSelect value={p.preset} options={rangeOptions} />
				<nav aria-label="Bars by" className="flex rounded-xl border bg-card">
					{GROUPINGS.map((g) => (
						<Segment
							key={g.value}
							to={href({ group: g.value })}
							on={p.group === g.value}
						>
							{g.label}
						</Segment>
					))}
				</nav>
				{p.group === "month" || p.group === "year" ? (
					<nav aria-label="Values" className="flex rounded-xl border bg-card">
						<Segment to={href({ value: null })} on={weekly}>
							Weekly average
						</Segment>
						<Segment to={href({ value: "total" })} on={!weekly}>
							Total
						</Segment>
					</nav>
				) : null}
			</div>
			{p.preset === "custom" ? (
				<form
					action="/attendance"
					className="flex flex-wrap items-end gap-2 rounded-2xl border bg-card p-3 print:hidden"
				>
					{Object.entries(toQuery(p, archived))
						.filter(([k]) => !["range", "from", "to", "group"].includes(k))
						.map(([k, v]) => (
							<input key={k} type="hidden" name={k} value={v} />
						))}
					<input type="hidden" name="range" value="custom" />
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
					<Button type="submit" size="sm">
						Show these dates
					</Button>
				</form>
			) : null}

			<div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)]">
				{/* Left: filters (folded above the chart on a phone). */}
				<aside className="hidden flex-col gap-4 md:flex print:hidden">
					{filters}
				</aside>

				{/* Right: the chart. */}
				<div className="flex min-w-0 flex-col gap-4">
					<details className="rounded-2xl border bg-card md:hidden print:hidden">
						<summary className="flex cursor-pointer items-center gap-2 p-4 font-semibold">
							<SlidersHorizontal className="size-4" aria-hidden="true" />
							Filters
							<span className="font-normal text-muted-foreground text-sm">
								· {filterSummary}
							</span>
						</summary>
						<div className="flex flex-col gap-4 border-t p-3">{filters}</div>
					</details>
					<section className="rounded-2xl border bg-card p-4 sm:p-5">
						<div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
							<h2 className="font-bold font-heading text-lg">
								{weekly ? "Average per week" : "Attendance"} by{" "}
								{groupingLabel?.toLowerCase()}
							</h2>
							<p className="text-muted-foreground text-sm">
								Average attendance:{" "}
								<span className="font-bold text-foreground tabular-nums">
									{fmt(report.weeklyAverage)}
								</span>{" "}
								a week
							</p>
						</div>
						{report.sessions ? (
							<AttendanceChart
								rows={report.rows}
								series={series}
								weekly={weekly}
							/>
						) : (
							<p className="py-16 text-center text-muted-foreground text-sm">
								{p.groups !== null && p.groups.length === 0
									? "No headcount groups picked. Tick some on the left."
									: "Nothing counted in these dates yet. Ushers enter counts from the members app (Serving → Headcounts), or tap “Enter counts”."}
							</p>
						)}
					</section>

					<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
						<Tile value={fmt(report.grandTotal)} label="Total counted" />
						<Tile
							value={report.best ? fmt(report.best.total) : "—"}
							label={
								report.best
									? `Biggest week (${periodLabel(report.best.key, "week").replace("Week of ", "")})`
									: "Biggest week"
							}
						/>
						<Tile value={String(report.sessions)} label="Services counted" />
						<Tile
							value={
								change === null
									? "—"
									: `${change > 0 ? "▲" : change < 0 ? "▼" : ""} ${Math.abs(change)}%`
							}
							label="Second half vs first half"
						/>
					</div>

					<details className="rounded-2xl border bg-card">
						<summary className="cursor-pointer p-4 font-semibold text-sm">
							See every number as a table · download for Excel
						</summary>
						<div className="border-t p-4">
							<div className="mb-3 flex justify-end print:hidden">
								<DownloadButtons query={toQuery(p, false)} />
							</div>
							<div className="overflow-x-auto">
								<table className="w-full min-w-max text-sm">
									<thead>
										<tr className="border-b text-left text-muted-foreground text-xs">
											<th className="py-2 pr-3 font-medium">{groupingLabel}</th>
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
											<th className="py-2 pl-2 text-right font-medium">
												Services
											</th>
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
				</div>
			</div>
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
