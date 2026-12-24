// Services (docs/07 § 93). The Overview ("This Sunday first") by default;
// ?view=plans is the Plans home (docs/07 § 59): a month calendar with
// service days and the next services on the left, each service type with
// its upcoming plans on the right. ⚙ holds teams and types.

import {
	CalendarDays,
	ChevronLeft,
	ChevronRight,
	Images,
	Inbox,
	LayoutGrid,
	MonitorPlay,
	Music,
	Plus,
	Presentation,
	Settings,
	Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Menu } from "@/components/menu";
import { menuButton, menuItem } from "@/components/menu-item";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrls } from "@/lib/storage/image-url";
import {
	monthKey,
	monthTitle,
	parseMonth,
	shiftMonth,
} from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { ServicesOverviewView } from "@/modules/service-planning/components/services-overview";
import { getServicesOverview } from "@/modules/service-planning/overview-queries";
import {
	getPlansHome,
	type PlanListItem,
} from "@/modules/service-planning/plans-queries";

export const metadata: Metadata = { title: "Services" };
export const dynamic = "force-dynamic";

function ago(d: Date, now: Date) {
	const days = Math.floor((now.getTime() - d.getTime()) / 86400000);
	if (days <= 0) return "today";
	if (days === 1) return "yesterday";
	if (days < 30) return `${days} days ago`;
	const months = Math.floor(days / 30);
	return months === 1 ? "a month ago" : `${months} months ago`;
}

function PlanRows({
	plans,
	tz,
	now,
	art,
}: {
	plans: PlanListItem[];
	tz: string;
	now: Date;
	art: Map<string, string>;
}) {
	if (!plans.length)
		return (
			<p className="px-4 py-3 text-muted-foreground text-sm">
				No upcoming plans.
			</p>
		);
	return (
		<ul className="divide-y divide-border">
			{plans.map((p) => {
				const pic = p.seriesImageKey ? art.get(p.seriesImageKey) : undefined;
				return (
					<li key={p.id}>
						<Link
							href={`/services/${p.id}`}
							className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 hover:bg-muted/50 sm:grid-cols-[6rem_12rem_1fr_auto]"
						>
							<span className="block aspect-video overflow-hidden rounded-md bg-muted">
								{pic ? (
									// biome-ignore lint/performance/noImgElement: signed, short-lived link.
									<img src={pic} alt="" className="size-full object-cover" />
								) : p.seriesTitle ? (
									<span className="flex size-full items-center justify-center p-1 text-center font-semibold text-[0.6rem] text-muted-foreground leading-tight">
										{p.seriesTitle}
									</span>
								) : null}
							</span>
							<span className="min-w-0">
								<span className="block font-medium">
									{formatInCampusTz(p.startsAt, tz, "longDate")}
								</span>
								{p.topic || p.title !== p.typeName ? (
									<span className="block truncate text-muted-foreground text-xs">
										{p.topic ?? p.title}
									</span>
								) : null}
							</span>
							<span className="hidden truncate text-muted-foreground text-sm sm:block">
								{p.seriesTitle ?? ""}
							</span>
							<span className="text-right text-muted-foreground text-xs">
								Updated {ago(p.updatedAt, now)}
							</span>
						</Link>
					</li>
				);
			})}
		</ul>
	);
}

export default async function PlansHomePage({
	searchParams,
}: {
	searchParams: Promise<{
		month?: string;
		view?: string;
		msg?: string;
		done?: string;
	}>;
}) {
	const sp = await searchParams;
	const user = await getCurrentUser();
	const now = new Date();
	const { timezone } = await getChurchPlace();
	const todayMonth = formatInCampusTz(
		now,
		timezone,
		"inputDatetimeLocal",
	).slice(0, 7);
	const ym = parseMonth(sp.month) ??
		parseMonth(todayMonth) ?? { year: 2026, month: 12 };
	const plansView = sp.view === "plans" || Boolean(sp.month);
	const [home, overview] = await Promise.all([
		plansView ? getPlansHome(user, ym.year, ym.month, now) : null,
		plansView ? null : getServicesOverview(user, now),
	]);
	const tz = home?.timezone ?? timezone;
	const prev = shiftMonth(ym.year, ym.month, -1);
	const next = shiftMonth(ym.year, ym.month, 1);
	const canCreate = can(user, "serviceplan.create");
	const canAssign = can(user, "serviceplan.assign");
	const canTypes = can(user, "servicetype.manage");
	const canLead = (user.ledTeamIds?.length ?? 0) > 0;
	const canTeams = can(user, "team.manage") || canAssign || canLead;
	const canSeries = can(user, "serviceplan.update");
	const canPresent = can(user, "present.view");
	const art = home
		? await signedImageUrls([
				...home.types.flatMap((t) => t.plans.map((p) => p.seriesImageKey)),
				...home.untyped.map((p) => p.seriesImageKey),
			])
		: new Map<string, string>();

	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				back={plansView ? { href: "/services", label: "Overview" } : undefined}
				title={plansView ? "All plans" : "Services"}
				actions={
					<>
						{canAssign || canLead ? (
							<Button asChild variant="outline">
								<Link href="/services/schedule">
									<LayoutGrid aria-hidden="true" />
									Matrix
								</Link>
							</Button>
						) : null}
						{canTeams ? (
							<Button asChild variant="outline">
								<Link href="/services/teams">
									<Users aria-hidden="true" />
									Teams
								</Link>
							</Button>
						) : null}
						{canSeries ? (
							<Button asChild variant="outline">
								<Link href="/services/series">
									<Images aria-hidden="true" />
									Series
								</Link>
							</Button>
						) : null}
						{canSeries ? (
							<Button asChild variant="outline">
								<Link href="/services/sermons">
									<MonitorPlay aria-hidden="true" />
									Sermons
								</Link>
							</Button>
						) : null}
						{canPresent ? (
							<Button asChild variant="outline">
								<Link href="/services/songs">
									<Music aria-hidden="true" />
									Songs
								</Link>
							</Button>
						) : null}
						{canPresent ? (
							<Button asChild variant="outline">
								<Link href="/services/media">
									<Images aria-hidden="true" />
									Media
								</Link>
							</Button>
						) : null}
						{canPresent ? (
							<Button asChild variant="outline">
								<a href="/present" target="_blank" rel="noopener">
									<Presentation aria-hidden="true" />
									Present
								</a>
							</Button>
						) : null}
						{canCreate ? (
							<Button asChild>
								<Link href="/services/new">
									<Plus aria-hidden="true" />
									New plan
								</Link>
							</Button>
						) : null}
						{canTeams || canTypes ? (
							<Menu
								label={
									<>
										<Settings className="size-4" aria-hidden="true" />
										<span className="sr-only">More</span>
									</>
								}
								summaryClassName={menuButton}
							>
								{canTeams ? (
									<Link href="/services/teams" className={menuItem}>
										<Users className="size-4" aria-hidden="true" />
										Serve teams
									</Link>
								) : null}
								{canAssign ? (
									<Link href="/services/teams/requests" className={menuItem}>
										<Inbox className="size-4" aria-hidden="true" />
										Requests to join
									</Link>
								) : null}
								{canTypes ? (
									<Link href="/services/types/new" className={menuItem}>
										<Plus className="size-4" aria-hidden="true" />
										New service type
									</Link>
								) : null}
								{canTypes ? (
									<Link href="/services/types" className={menuItem}>
										<Settings className="size-4" aria-hidden="true" />
										All service types
									</Link>
								) : null}
							</Menu>
						) : null}
					</>
				}
			/>

			{sp.msg ? (
				<p
					role="alert"
					className="rounded-xl bg-rose-50 p-3 text-rose-800 text-sm dark:bg-rose-950 dark:text-rose-200"
				>
					{sp.msg}
				</p>
			) : null}
			{sp.done ? (
				<p
					role="status"
					className="rounded-xl bg-emerald-50 p-3 text-emerald-900 text-sm dark:bg-emerald-950 dark:text-emerald-100"
				>
					{sp.done}
				</p>
			) : null}

			{overview ? (
				<ServicesOverviewView data={overview} now={now} canCreate={canCreate} />
			) : null}

			{home ? (
				<div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
					<aside className="flex flex-col gap-4">
						<section
							className="rounded-2xl border bg-card p-3"
							aria-label="Month"
						>
							<div className="mb-2 flex items-center gap-1">
								<h2 className="flex-1 font-semibold">
									{monthTitle(ym.year, ym.month)}
								</h2>
								<Link
									href={`/services?view=plans&month=${monthKey(prev.year, prev.month)}`}
									className="rounded-md p-1.5 hover:bg-muted"
									aria-label="Previous month"
								>
									<ChevronLeft className="size-4" />
								</Link>
								<Link
									href="/services?view=plans"
									className="rounded-md px-1.5 py-1 text-xs hover:bg-muted"
								>
									Today
								</Link>
								<Link
									href={`/services?view=plans&month=${monthKey(next.year, next.month)}`}
									className="rounded-md p-1.5 hover:bg-muted"
									aria-label="Next month"
								>
									<ChevronRight className="size-4" />
								</Link>
							</div>
							<table className="w-full table-fixed text-center text-sm">
								<thead>
									<tr className="text-muted-foreground text-xs">
										{["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
											// biome-ignore lint/suspicious/noArrayIndexKey: fixed weekday header.
											<th key={i} className="pb-1 font-medium">
												{d}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{home.weeks.map((week) => (
										<tr key={week[0]}>
											{week.map((day) => {
												const inMonth =
													day.slice(0, 7) === monthKey(ym.year, ym.month);
												const planId = home.serviceDays[day];
												const isToday = day === home.today;
												const inner = (
													<span
														className={`relative mx-auto flex size-8 items-center justify-center rounded-full ${isToday ? "bg-muted font-semibold" : ""} ${planId ? "font-semibold text-hc-accent" : ""} ${inMonth ? "" : "text-muted-foreground/60"}`}
													>
														{Number(day.slice(8))}
														{planId ? (
															<span
																aria-hidden="true"
																className="absolute bottom-0.5 size-1 rounded-full bg-hc-teal"
															/>
														) : null}
													</span>
												);
												return (
													<td key={day} className="p-0.5">
														{planId ? (
															<Link
																href={`/services/${planId}`}
																aria-label={`Service on ${day}`}
																className="block rounded-full hover:bg-muted"
															>
																{inner}
															</Link>
														) : (
															inner
														)}
													</td>
												);
											})}
										</tr>
									))}
								</tbody>
							</table>
							<Link
								href="/calendar"
								className="mt-2 flex items-center justify-center gap-1.5 rounded-md border py-1.5 text-sm hover:bg-muted"
							>
								<CalendarDays className="size-4" aria-hidden="true" />
								Church calendar
							</Link>
						</section>

						<section aria-label="Next services" className="flex flex-col gap-3">
							{home.upcoming.map((p) => (
								<div key={p.id}>
									<p className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
										{formatInCampusTz(p.startsAt, tz, "weekdayDate")}
									</p>
									<Link
										href={`/services/${p.id}`}
										className="mt-1 flex items-baseline gap-2 border-hc-teal border-l-2 py-1 pl-3 hover:bg-muted/50"
									>
										<span className="min-w-0 flex-1">
											<span className="block truncate font-medium">
												{p.typeName}
											</span>
											{p.seriesTitle ? (
												<span className="block truncate text-muted-foreground text-xs">
													{p.seriesTitle}
												</span>
											) : null}
										</span>
										<span className="shrink-0 text-muted-foreground text-xs">
											{formatInCampusTz(p.startsAt, tz, "time")}
										</span>
									</Link>
								</div>
							))}
						</section>
					</aside>

					<section
						className="flex min-w-0 flex-col gap-3"
						aria-label="Service types"
					>
						<div className="flex items-center gap-2">
							<h2 className="font-semibold text-lg">Service types</h2>
							{canTypes ? (
								<Button asChild size="sm" variant="outline" className="ml-auto">
									<Link href="/services/types/new">
										<Plus className="size-4" aria-hidden="true" />
										Add type
									</Link>
								</Button>
							) : null}
						</div>
						{home.types.map((t, i) => (
							<details
								key={t.id}
								open={i === 0 || t.plans.length > 0}
								className="group overflow-hidden rounded-2xl border bg-card"
							>
								<summary className="flex cursor-pointer list-none items-center gap-2 bg-muted/40 px-4 py-3 [&::-webkit-details-marker]:hidden">
									<ChevronRight
										className="size-4 shrink-0 transition-transform group-open:rotate-90"
										aria-hidden="true"
									/>
									<span className="flex-1 font-semibold">{t.name}</span>
									<Link
										href={`/services/types/${t.id}`}
										className="rounded-md px-2 py-1 text-muted-foreground text-xs hover:bg-muted hover:text-foreground"
									>
										Templates & settings
									</Link>
								</summary>
								<PlanRows plans={t.plans} tz={tz} now={now} art={art} />
								{canCreate ? (
									<div className="border-t px-4 py-2">
										<Button asChild size="sm" variant="outline">
											<Link href={`/services/new?type=${t.id}`}>
												<Plus className="size-4" aria-hidden="true" />
												Add plans
											</Link>
										</Button>
									</div>
								) : null}
							</details>
						))}
						{home.untyped.length ? (
							<details
								open
								className="group overflow-hidden rounded-2xl border bg-card"
							>
								<summary className="flex cursor-pointer list-none items-center gap-2 bg-muted/40 px-4 py-3 [&::-webkit-details-marker]:hidden">
									<ChevronRight
										className="size-4 shrink-0 transition-transform group-open:rotate-90"
										aria-hidden="true"
									/>
									<span className="flex-1 font-semibold">Other services</span>
								</summary>
								<PlanRows plans={home.untyped} tz={tz} now={now} art={art} />
							</details>
						) : null}
						{home.types.length === 0 && home.untyped.length === 0 ? (
							<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
								No service types yet.
							</p>
						) : null}
					</section>
				</div>
			) : null}
		</main>
	);
}
