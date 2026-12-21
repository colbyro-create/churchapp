import {
	BarChart3,
	Cake,
	CalendarCheck,
	CalendarClock,
	ClipboardList,
	DoorOpen,
	HandHeart,
	ListChecks,
	Music,
	Ticket,
	UserPlus,
} from "lucide-react";
import Link from "next/link";
import {
	DashboardCard,
	EmptyState,
	PersonGrid,
	PersonRow,
} from "@/components/shell/dashboard-card";
import { Launchpad } from "@/components/shell/launchpad";
import { leaderSections } from "@/components/shell/module-access";
import { NeedsYou, type NeedsYouItem } from "@/components/shell/needs-you";
import { getSectionBadges } from "@/components/shell/section-badges";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { listPendingApprovals } from "@/modules/calendar/queries";
import {
	formatUpcomingDay,
	ordinal,
	shortYmd,
} from "@/modules/dashboard/dates";
import {
	listNewProfiles,
	listPlansForecast,
	listUnplannedSundays,
	listUpcomingAnniversaries,
	listUpcomingBirthdays,
} from "@/modules/dashboard/queries";
import { countPendingFacilityRequests } from "@/modules/facility/queries";
import { countNewResponses } from "@/modules/forms/queries";
import { countNewPrayerRequests } from "@/modules/prayer/queries";
import { listRegistrations } from "@/modules/registrations/queries";
import { respondToAssignmentFormAction } from "@/modules/service-planning/assignments/actions";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";
import { getPeopleStats } from "@/modules/stats/queries";
import { countMyTasks } from "@/modules/workflows/queries";

// Every authed page is per-user — skip static prerendering at build time.
export const dynamic = "force-dynamic";

const STATUS: Record<
	"unconfirmed" | "confirmed" | "declined",
	{ label: string; cls: string }
> = {
	unconfirmed: {
		label: "Needs reply",
		cls: "bg-hc-sun/25 text-amber-700 dark:text-hc-sun",
	},
	confirmed: {
		label: "Confirmed",
		cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
	},
	declined: {
		label: "Declined",
		cls: "bg-hc-coral/15 text-red-700 dark:text-hc-coral",
	},
};

function greeting(now: Date): string {
	const hour = Number(
		now.toLocaleString("en-US", {
			hour: "numeric",
			hour12: false,
			timeZone: "America/Chicago",
		}),
	);
	if (hour < 12) return "Good morning";
	if (hour < 17) return "Good afternoon";
	return "Good evening";
}

export default async function HomePage() {
	const user = await getCurrentUser();
	const now = new Date();
	const leader = can(user, "dashboard.leader_cards");
	// Leader cards also need access to the data behind them.
	const seesPeople = leader && can(user, "people.read");
	const seesPlans = leader && can(user, "serviceplan.read");
	const seesStats = leader && can(user, "people.stats");
	const approves = leader && can(user, "event.approve");
	const readsPrayer = can(user, "prayer.read");
	const reviewsRooms = leader && can(user, "facility.review");

	const [
		myAssignments,
		birthdays,
		anniversaries,
		newProfiles,
		forecast,
		stats,
		pendingApprovals,
		signups,
		newPrayers,
		newResponses,
		myTasks,
		unplanned,
		facility,
		badges,
	] = await Promise.all([
		listMyAssignments(user),
		seesPeople ? listUpcomingBirthdays(user, { today: now }) : null,
		seesPeople ? listUpcomingAnniversaries(user, { today: now }) : null,
		seesPeople ? listNewProfiles(user, { today: now }) : null,
		seesPlans ? listPlansForecast(user, { today: now }) : null,
		seesStats ? getPeopleStats(user, { today: now }) : null,
		approves ? listPendingApprovals(user, now) : null,
		listRegistrations(user, now),
		readsPrayer ? countNewPrayerRequests(user) : null,
		countNewResponses(user),
		countMyTasks(user, now),
		seesPlans ? listUnplannedSundays(user, { today: now }) : null,
		reviewsRooms ? countPendingFacilityRequests(user) : null,
		getSectionBadges(user),
	]);
	const nextPlan = forecast?.[0] ?? null;
	const needsYou: NeedsYouItem[] = [
		{
			key: "prayer",
			href: "/prayer",
			icon: HandHeart,
			count: newPrayers ?? 0,
			label: newPrayers === 1 ? "New prayer request" : "New prayer requests",
		},
		{
			key: "forms",
			href: "/people/forms",
			icon: ClipboardList,
			count: newResponses,
			label: newResponses === 1 ? "Form response" : "Form responses",
		},
		{
			key: "approvals",
			href: "/calendar/approvals",
			icon: CalendarCheck,
			count: pendingApprovals?.length ?? 0,
			label: "Events to approve",
			note: pendingApprovals?.[0]?.name,
		},
		{
			key: "facility",
			href: "/calendar/requests",
			icon: DoorOpen,
			count: facility ?? 0,
			label: facility === 1 ? "Building request" : "Building requests",
		},
		{
			key: "tasks",
			href: "/tasks",
			icon: ListChecks,
			count: myTasks?.total ?? 0,
			label: myTasks?.total === 1 ? "Follow-up task" : "Follow-up tasks",
			note: myTasks?.overdue ? `${myTasks.overdue} overdue` : undefined,
			urgent: Boolean(myTasks?.overdue),
		},
	];
	const showsNeedsYou =
		leader || readsPrayer || newResponses > 0 || Boolean(myTasks?.total);
	// Open sign-ups, plus any your family is in (even once closed).
	const homeSignups = signups.filter((r) => r.window.open || r.mineCount > 0);
	const celebrations = [
		...(birthdays ?? []).map((b) => ({ ...b, kind: "Birthday" as const })),
		...(anniversaries ?? []).map((a) => ({
			...a,
			kind: `${ordinal(a.years)} anniversary`,
		})),
	]
		.sort((x, y) => x.daysAway - y.daysAway || x.name.localeCompare(y.name))
		.slice(0, 8);
	const updated = `Updated ${now.toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		timeZone: "America/Chicago",
	})}`;

	return (
		<div className="flex flex-col gap-6">
			<section className="hc-hero relative overflow-hidden rounded-3xl px-5 py-6 text-white shadow-lg sm:px-8 sm:py-8">
				<p className="font-serif text-hc-sun text-lg italic sm:text-xl">
					{greeting(now)},
				</p>
				<p className="font-extrabold font-heading text-3xl tracking-tight sm:text-5xl">
					{user.firstName || "friend"}
				</p>
				<p className="mt-1 text-base text-white/75">
					{now.toLocaleDateString("en-US", {
						weekday: "long",
						month: "long",
						day: "numeric",
						timeZone: "America/Chicago",
					})}
				</p>
				{nextPlan ? (
					<Link
						href={`/services/${nextPlan.id}`}
						className="mt-4 block rounded-2xl bg-white/10 px-4 py-3 hover:bg-white/15 sm:absolute sm:top-1/2 sm:right-8 sm:mt-0 sm:max-w-xs sm:-translate-y-1/2 sm:text-right"
					>
						<span className="block text-sm text-white/70">Next service</span>
						<span className="block truncate font-bold font-heading text-lg">
							{nextPlan.title}
						</span>
						<span className="block text-sm text-white/80">
							{formatInCampusTz(
								nextPlan.startsAt,
								nextPlan.timezone,
								"datetime",
							)}{" "}
							· {nextPlan.assignmentCount} scheduled
						</span>
					</Link>
				) : null}
			</section>

			{!user.personId && can(user, "people.create_self") ? (
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-hc-teal bg-card p-4">
					<p className="text-base">
						Your account isn&apos;t tied to a person record yet, so joining
						groups and serve teams won&apos;t work.
					</p>
					<Link
						href="/my/start?back=%2F"
						className="inline-flex h-11 items-center rounded-full bg-hc-teal-dark px-5 font-semibold text-white"
					>
						Set up your profile
					</Link>
				</div>
			) : null}

			<Launchpad allowed={leaderSections(user)} badges={badges} />

			{showsNeedsYou ? <NeedsYou items={needsYou} /> : null}

			<div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
				{user.personId && myAssignments.length > 0 ? (
					<DashboardCard
						title="My schedule"
						icon={CalendarClock}
						tone="teal"
						updatedLabel={updated}
					>
						{
							<ul className="flex flex-col divide-y">
								{myAssignments.slice(0, 4).map((a) => (
									<li
										key={a.id}
										className="flex flex-col gap-3 py-4 first:pt-0"
									>
										<div className="flex items-start gap-2">
											<Link
												href={`/services/${a.plan.id}`}
												className="min-w-0 flex-1 hover:underline"
											>
												<span className="block truncate font-semibold text-lg">
													{a.plan.title}
												</span>
												<span className="text-muted-foreground text-sm">
													{formatInCampusTz(
														a.plan.event.startsAt,
														a.plan.event.campus.timezone,
														"datetime",
													)}{" "}
													· {a.teamPosition.name}
												</span>
											</Link>
											<span
												className={`shrink-0 rounded-full px-3 py-1 font-semibold text-sm ${STATUS[a.status].cls}`}
											>
												{STATUS[a.status].label}
											</span>
										</div>
										{a.status === "unconfirmed" ? (
											<div className="flex gap-2">
												{(["confirmed", "declined"] as const).map((r) => (
													<form key={r} action={respondToAssignmentFormAction}>
														<input
															type="hidden"
															name="assignmentId"
															value={a.id}
														/>
														<input
															type="hidden"
															name="planId"
															value={a.plan.id}
														/>
														<input type="hidden" name="response" value={r} />
														<Button
															type="submit"
															variant={
																r === "confirmed" ? "default" : "outline"
															}
															className="h-11 rounded-full px-5 text-base"
														>
															{r === "confirmed" ? "Accept" : "Decline"}
														</Button>
													</form>
												))}
											</div>
										) : null}
									</li>
								))}
							</ul>
						}
					</DashboardCard>
				) : null}

				{leader && stats ? (
					<DashboardCard
						title="Church at a glance"
						icon={BarChart3}
						tone="deep"
						href="/people/stats"
						updatedLabel={updated}
					>
						<dl className="grid grid-cols-2 gap-x-4 gap-y-6">
							{[
								{ label: "People", value: stats.total },
								{ label: "Households", value: stats.households },
								{ label: "New this month", value: stats.newThisMonth },
								{ label: "No email on file", value: stats.missing.email },
							].map((t) => (
								<div key={t.label}>
									<dd className="font-extrabold font-heading text-4xl tabular-nums">
										{t.value}
									</dd>
									<dt className="text-base text-muted-foreground">{t.label}</dt>
								</div>
							))}
						</dl>
						{stats.includesChildren ? null : (
							<p className="mt-4 text-muted-foreground text-sm">Adults only.</p>
						)}
					</DashboardCard>
				) : null}

				{leader && birthdays ? (
					<DashboardCard
						title="Birthdays & anniversaries"
						icon={Cake}
						tone="sun"
						updatedLabel={updated}
					>
						{celebrations.length === 0 ? (
							<EmptyState>
								No birthdays or anniversaries in the next 30 days.
							</EmptyState>
						) : (
							<PersonGrid>
								{celebrations.map((c) => (
									<PersonRow
										key={`${c.kind}-${c.personId}`}
										href={`/people/${c.personId}`}
										name={c.name}
										sub={`${formatUpcomingDay(c.daysAway, now)} · ${c.kind}`}
									/>
								))}
							</PersonGrid>
						)}
					</DashboardCard>
				) : null}

				{leader && newProfiles ? (
					<DashboardCard
						title="New profiles"
						icon={UserPlus}
						tone="coral"
						href="/people"
						updatedLabel={updated}
					>
						<p className="mb-4 text-base text-muted-foreground">
							<span className="mr-2 font-extrabold font-heading text-4xl text-foreground">
								{newProfiles.total}
							</span>
							in the last 30 days
						</p>
						{newProfiles.recent.length === 0 ? (
							<EmptyState>No new people yet this month.</EmptyState>
						) : (
							<PersonGrid>
								{newProfiles.recent.map((p) => (
									<PersonRow
										key={p.personId}
										href={`/people/${p.personId}`}
										name={p.name}
									/>
								))}
							</PersonGrid>
						)}
					</DashboardCard>
				) : null}

				{leader && forecast ? (
					<DashboardCard
						title="Plans forecast"
						icon={Music}
						tone="lagoon"
						href="/services"
						updatedLabel={updated}
					>
						{unplanned?.length ? (
							<Link
								href="/services/new"
								className="mb-4 flex flex-col gap-1 rounded-2xl bg-hc-coral/15 px-4 py-3 hover:bg-hc-coral/25"
							>
								<span className="font-semibold text-base text-red-800 dark:text-hc-coral">
									{unplanned.length}{" "}
									{unplanned.length === 1 ? "Sunday has" : "Sundays have"} no
									plan yet
								</span>
								<span className="text-sm">
									{unplanned.slice(0, 4).map(shortYmd).join(", ")}
									{unplanned.length > 4 ? "…" : ""} · Add them
								</span>
							</Link>
						) : null}
						{forecast.length === 0 ? (
							<EmptyState>No upcoming services planned yet.</EmptyState>
						) : (
							<ul className="flex flex-col gap-2">
								{forecast.map((p) => (
									<li key={p.id}>
										<Link
											href={`/services/${p.id}`}
											className="-mx-2 block rounded-2xl px-2 py-2 hover:bg-muted/60"
										>
											<span className="block font-semibold text-lg">
												{p.title}
											</span>
											<span className="text-muted-foreground text-sm">
												{formatInCampusTz(p.startsAt, p.timezone, "datetime")} ·{" "}
												{p.assignmentCount} scheduled
											</span>
										</Link>
									</li>
								))}
							</ul>
						)}
					</DashboardCard>
				) : null}

				{homeSignups.length ? (
					<DashboardCard
						title="Registrations"
						icon={Ticket}
						tone="coral"
						href="/registrations"
						updatedLabel={updated}
					>
						<ul className="flex flex-col gap-1">
							{homeSignups.slice(0, 4).map((r) => (
								<li
									key={r.id}
									className="flex min-h-12 items-center gap-3 text-base"
								>
									<span
										aria-hidden="true"
										className="size-3.5 shrink-0 rounded-full"
										style={{ background: r.color }}
									/>
									<Link
										href={`/registrations/${r.id}`}
										className="min-w-0 flex-1 truncate py-3 font-semibold hover:underline"
									>
										{r.eventName}
									</Link>
									<span className="shrink-0 text-muted-foreground text-sm">
										{r.mineCount
											? "Signed up"
											: r.spotsLeft === null
												? "Open"
												: r.spotsLeft
													? `${r.spotsLeft} left`
													: "Waitlist"}
									</span>
								</li>
							))}
						</ul>
						{homeSignups.length > 4 ? (
							<p className="mt-2 text-muted-foreground text-sm">
								+{homeSignups.length - 4} more
							</p>
						) : null}
					</DashboardCard>
				) : null}
			</div>
		</div>
	);
}
