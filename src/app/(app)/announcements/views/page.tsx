// Leader app — members app page views (docs/07 § 110). Daily counts only;
// nobody's visits are listed.
import { Eye, TrendingDown, TrendingUp, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bigTab, bigTabsRow } from "@/components/big-tabs";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	getViewsReport,
	REPORT_DAYS,
	type ReportDays,
} from "@/modules/page-views/queries";

export const metadata: Metadata = { title: "Page views" };
export const dynamic = "force-dynamic";

const fmt = new Intl.NumberFormat("en-US");

function shortDay(ymd: string): string {
	const [y, m, d] = ymd.split("-").map(Number);
	return new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1)).toLocaleDateString(
		"en-US",
		{ month: "short", day: "numeric", timeZone: "UTC" },
	);
}

export default async function PageViewsPage({
	searchParams,
}: {
	searchParams: Promise<{ days?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "views.read")) notFound();
	const sp = await searchParams;
	const days = (REPORT_DAYS as readonly number[]).includes(Number(sp.days))
		? (Number(sp.days) as ReportDays)
		: 30;
	const { timezone } = await getChurchPlace();
	const r = await getViewsReport(user, { days, timezone });
	const peak = Math.max(1, ...r.daily);
	const change =
		r.previousTotal > 0
			? Math.round(((r.total - r.previousTotal) / r.previousTotal) * 100)
			: null;
	const topSection = Math.max(1, ...r.sections.map((s) => s.views));
	const labelEvery = days <= 7 ? 1 : days <= 30 ? 7 : 14;

	return (
		<main className="flex w-full flex-col gap-6">
			<div>
				<h1 className="font-bold font-heading text-2xl">Page views</h1>
				<p className="text-muted-foreground text-sm">
					How often pages in the members app are opened. We only keep daily
					totals, never who looked at what.
				</p>
			</div>

			<nav aria-label="How far back" className={bigTabsRow}>
				{REPORT_DAYS.map((d) => (
					<Link
						key={d}
						href={`/announcements/views?days=${d}`}
						aria-current={d === days ? "page" : undefined}
						className={bigTab(d === days)}
					>
						Last {d} days
					</Link>
				))}
			</nav>

			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-5">
					<span className="flex items-center gap-2 text-muted-foreground text-sm">
						<Eye className="size-4" aria-hidden="true" />
						Page views
					</span>
					<span className="font-extrabold font-heading text-4xl tabular-nums">
						{fmt.format(r.total)}
					</span>
					{change !== null ? (
						<span className="flex items-center gap-1 text-muted-foreground text-sm">
							{change >= 0 ? (
								<TrendingUp
									className="size-4 text-hc-accent"
									aria-hidden="true"
								/>
							) : (
								<TrendingDown
									className="size-4 text-hc-coral"
									aria-hidden="true"
								/>
							)}
							{change >= 0 ? "+" : ""}
							{change}% from the {days} days before
						</span>
					) : null}
				</div>
				<div className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-5">
					<span className="flex items-center gap-2 text-muted-foreground text-sm">
						<Users className="size-4" aria-hidden="true" />
						People who opened the app
					</span>
					<span className="font-extrabold font-heading text-4xl tabular-nums">
						{fmt.format(r.uniqueVisitors)}
					</span>
					<span className="text-muted-foreground text-sm">
						Signed in. Guests on shared links count as views only.
					</span>
				</div>
			</div>

			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
				<h2 className="font-semibold">Views each day</h2>
				{r.total === 0 ? (
					<p className="text-muted-foreground text-sm">
						No views yet. Counting started when this was turned on.
					</p>
				) : (
					<div className="overflow-x-auto">
						<div
							className="flex h-48 min-w-full items-end gap-[2px]"
							role="img"
							aria-label={`Views each day, highest ${peak}`}
						>
							{r.daily.map((v, i) => (
								<div
									key={r.days[i]}
									title={`${shortDay(r.days[i] ?? "")}: ${v} views · ${r.visitors[i]} people`}
									className="flex h-full min-w-1 flex-1 flex-col justify-end"
								>
									<div
										className="rounded-t-[4px] bg-hc-teal-dark dark:bg-hc-teal"
										style={{ height: `${(v / peak) * 100}%` }}
									/>
								</div>
							))}
						</div>
						<div className="mt-1 flex min-w-full gap-[2px] text-muted-foreground text-xs">
							{r.days.map((d, i) => (
								<span key={d} className="min-w-1 flex-1 whitespace-nowrap">
									{(r.days.length - 1 - i) % labelEvery === 0
										? shortDay(d)
										: ""}
								</span>
							))}
						</div>
					</div>
				)}
			</section>

			<div className="grid gap-4 lg:grid-cols-2">
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
					<h2 className="font-semibold">By part of the app</h2>
					{r.sections.length === 0 ? (
						<p className="text-muted-foreground text-sm">Nothing yet.</p>
					) : (
						<ul className="flex flex-col gap-2">
							{r.sections.map((s) => (
								<li
									key={s.label}
									className="grid grid-cols-[8rem_minmax(0,1fr)_auto] items-center gap-3 text-sm"
								>
									<span className="truncate">{s.label}</span>
									<span className="h-3 rounded-full bg-muted">
										<span
											className="block h-3 rounded-full bg-hc-teal-dark dark:bg-hc-teal"
											style={{ width: `${(s.views / topSection) * 100}%` }}
										/>
									</span>
									<span className="tabular-nums">{fmt.format(s.views)}</span>
								</li>
							))}
						</ul>
					)}
				</section>
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
					<h2 className="font-semibold">Most opened</h2>
					<p className="text-muted-foreground text-xs">
						Events, groups, sign-ups and News pages.
					</p>
					{r.top.length === 0 ? (
						<p className="text-muted-foreground text-sm">Nothing yet.</p>
					) : (
						<ol className="flex flex-col divide-y divide-border">
							{r.top.map((t) => (
								<li
									key={t.key}
									className="flex items-center justify-between gap-3 py-2 text-sm"
								>
									<span className="min-w-0">
										<span className="block truncate font-semibold">
											{t.label}
										</span>
										<span className="text-muted-foreground text-xs">
											{t.kind}
										</span>
									</span>
									<span className="tabular-nums">{fmt.format(t.views)}</span>
								</li>
							))}
						</ol>
					)}
				</section>
			</div>
		</main>
	);
}
