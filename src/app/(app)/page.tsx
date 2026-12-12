import {
	BarChart3,
	Cake,
	CalendarCheck,
	CalendarClock,
	CalendarDays,
	ClipboardList,
	HandHeart,
	Music,
	Ticket,
	UserPlus,
	UserRound,
	Users,
} from "lucide-react";
import Link from "next/link";
import { DashboardCard, EmptyState } from "@/components/shell/dashboard-card";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { listPendingApprovals } from "@/modules/calendar/queries";
import { formatUpcomingDay, ordinal } from "@/modules/dashboard/dates";
import {
	listNewProfiles,
	listPlansForecast,
	listUpcomingAnniversaries,
	listUpcomingBirthdays,
} from "@/modules/dashboard/queries";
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
	]);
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

	const quickLinks = [
		can(user, "calendar.view")
			? {
					href: "/calendar",
					label: "Calendar",
					icon: CalendarDays,
					cls: "bg-hc-teal text-hc-deep",
				}
			: null,
		can(user, "people.read")
			? {
					href: "/people",
					label: "People",
					icon: Users,
					cls: "bg-hc-coral text-hc-deep",
				}
			: null,
		can(user, "serviceplan.read")
			? {
					href: "/services",
					label: "Services",
					icon: Music,
					cls: "bg-hc-sun text-hc-deep",
				}
			: null,
		user.personId
			? {
					href: `/people/${user.personId}`,
					label: "My profile",
					icon: UserRound,
					cls: "bg-white/15 text-white ring-1 ring-white/25",
				}
			: null,
	].filter((q) => q !== null);

	return (
		<div className="flex flex-col gap-6">
			<section className="hc-hero relative overflow-hidden rounded-3xl px-5 py-6 text-white shadow-lg sm:px-8 sm:py-8">
				<p className="font-serif text-hc-sun text-lg italic sm:text-xl">
					{greeting(now)},
				</p>
				<p className="font-extrabold font-heading text-3xl tracking-tight sm:text-5xl">
					{user.firstName || "friend"}
				</p>
				<p className="mt-1 text-sm text-white/75">
					{now.toLocaleDateString("en-US", {
						weekday: "long",
						month: "long",
						day: "numeric",
						timeZone: "America/Chicago",
					})}
				</p>
				{quickLinks.length > 0 ? (
					<nav aria-label="Quick links" className="mt-5 flex flex-wrap gap-2">
						{quickLinks.map((q) => (
							<Link
								key={q.href}
								href={q.href}
								className={`inline-flex h-10 items-center gap-2 rounded-full px-4 font-bold font-heading text-sm shadow-sm transition hover:brightness-105 ${q.cls}`}
							>
								<q.icon className="size-4" aria-hidden="true" />
								{q.label}
							</Link>
						))}
					</nav>
				) : null}
			</section>

			<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
				<DashboardCard
					title="My schedule"
					icon={CalendarClock}
					tone="teal"
					updatedLabel={updated}
				>
					{!user.personId || myAssignments.length === 0 ? (
						<EmptyState>
							Nothing on your schedule yet. When you&rsquo;re scheduled to
							serve, it shows up here.
						</EmptyState>
					) : (
						<ul className="flex flex-col divide-y">
							{myAssignments.slice(0, 4).map((a) => (
								<li key={a.id} className="flex flex-col gap-2 py-3 first:pt-0">
									<div className="flex items-start gap-2">
										<Link
											href={`/services/${a.plan.id}`}
											className="min-w-0 flex-1 hover:underline"
										>
											<span className="block truncate font-semibold">
												{a.plan.title}
											</span>
											<span className="text-muted-foreground text-xs">
												{formatInCampusTz(
													a.plan.event.startsAt,
													a.plan.event.campus.timezone,
													"datetime",
												)}{" "}
												· {a.teamPosition.name}
											</span>
										</Link>
										<span
											className={`shrink-0 rounded-full px-2 py-0.5 font-medium text-xs ${STATUS[a.status].cls}`}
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
														size="sm"
														variant={r === "confirmed" ? "default" : "outline"}
														className="rounded-full"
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
					)}
				</DashboardCard>

				{leader && stats ? (
					<DashboardCard
						title="Church at a glance"
						icon={BarChart3}
						tone="deep"
						href="/people/stats"
						updatedLabel={updated}
					>
						<dl className="grid grid-cols-2 gap-3">
							{[
								{ label: "People", value: stats.total },
								{ label: "Households", value: stats.households },
								{ label: "New this month", value: stats.newThisMonth },
								{ label: "No email on file", value: stats.missing.email },
							].map((t) => (
								<div key={t.label}>
									<dd className="font-extrabold font-heading text-2xl tabular-nums">
										{t.value}
									</dd>
									<dt className="text-muted-foreground text-xs">{t.label}</dt>
								</div>
							))}
						</dl>
						{stats.includesChildren ? null : (
							<p className="mt-3 text-muted-foreground text-xs">Adults only.</p>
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
							<ul className="flex flex-col gap-2.5">
								{celebrations.map((c) => (
									<li
										key={`${c.kind}-${c.personId}`}
										className="flex items-center gap-2"
									>
										<Link
											href={`/people/${c.personId}`}
											className="min-w-0 flex-1 hover:underline"
										>
											<span className="block truncate font-medium">
												{c.name}
											</span>
											<span className="block text-muted-foreground text-xs">
												{c.kind}
											</span>
										</Link>
										<span className="shrink-0 text-muted-foreground text-xs">
											{formatUpcomingDay(c.daysAway, now)}
										</span>
									</li>
								))}
							</ul>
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
						<p className="font-extrabold font-heading text-3xl">
							{newProfiles.total}
						</p>
						<p className="mb-3 text-muted-foreground text-xs">
							in the last 30 days
						</p>
						{newProfiles.recent.length === 0 ? (
							<EmptyState>No new people yet this month.</EmptyState>
						) : (
							<ul className="flex flex-col gap-2">
								{newProfiles.recent.map((p) => (
									<li key={p.personId}>
										<Link
											href={`/people/${p.personId}`}
											className="font-medium hover:underline"
										>
											{p.name}
										</Link>
									</li>
								))}
							</ul>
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
						{forecast.length === 0 ? (
							<EmptyState>No upcoming services planned yet.</EmptyState>
						) : (
							<ul className="flex flex-col gap-3">
								{forecast.map((p) => (
									<li key={p.id}>
										<Link
											href={`/services/${p.id}`}
											className="block font-semibold hover:underline"
										>
											{p.title}
										</Link>
										<span className="text-muted-foreground text-xs">
											{formatInCampusTz(p.startsAt, p.timezone, "datetime")} ·{" "}
											{p.assignmentCount} scheduled
										</span>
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
						<ul className="flex flex-col gap-2">
							{homeSignups.slice(0, 4).map((r) => (
								<li key={r.id} className="flex items-center gap-2 text-sm">
									<span
										aria-hidden="true"
										className="size-2.5 shrink-0 rounded-full"
										style={{ background: r.color }}
									/>
									<Link
										href={`/registrations/${r.id}`}
										className="min-w-0 flex-1 truncate font-medium hover:underline"
									>
										{r.eventName}
									</Link>
									<span className="shrink-0 text-muted-foreground text-xs">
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
							<p className="mt-2 text-muted-foreground text-xs">
								+{homeSignups.length - 4} more
							</p>
						) : null}
					</DashboardCard>
				) : null}

				{newPrayers !== null ? (
					<DashboardCard
						title="Prayer requests"
						icon={HandHeart}
						tone="plum"
						href="/prayer"
						updatedLabel={updated}
					>
						{newPrayers === 0 ? (
							<EmptyState>No new prayer requests.</EmptyState>
						) : (
							<p>
								<span className="font-bold font-heading text-3xl">
									{newPrayers}
								</span>{" "}
								new {newPrayers === 1 ? "request" : "requests"} from the members
								app.
							</p>
						)}
					</DashboardCard>
				) : null}

				{newResponses > 0 ? (
					<DashboardCard
						title="Form responses"
						icon={ClipboardList}
						tone="plum"
						href="/people/forms"
						updatedLabel={updated}
					>
						<p>
							<span className="font-bold font-heading text-3xl">
								{newResponses}
							</span>{" "}
							new {newResponses === 1 ? "response" : "responses"} to read.
						</p>
					</DashboardCard>
				) : null}

				{pendingApprovals?.length ? (
					<DashboardCard
						title="Waiting for approval"
						icon={CalendarCheck}
						tone="sun"
						href="/calendar/approvals"
						updatedLabel={updated}
					>
						<ul className="flex flex-col gap-2">
							{pendingApprovals.slice(0, 4).map((r) => (
								<li key={r.id} className="flex items-center gap-2 text-sm">
									<span
										aria-hidden="true"
										className="size-2.5 shrink-0 rounded-full"
										style={{ background: r.color }}
									/>
									<span className="min-w-0 flex-1 truncate font-medium">
										{r.name}
									</span>
									<span className="shrink-0 text-muted-foreground text-xs">
										{r.startsAt.toLocaleDateString("en-US", {
											month: "short",
											day: "numeric",
											timeZone: "America/Chicago",
										})}
									</span>
								</li>
							))}
						</ul>
						{pendingApprovals.length > 4 ? (
							<p className="mt-2 text-muted-foreground text-xs">
								+{pendingApprovals.length - 4} more
							</p>
						) : null}
					</DashboardCard>
				) : null}

				{myTasks ? (
					<DashboardCard
						title="My tasks"
						icon={ClipboardList}
						tone="plum"
						href="/tasks"
						updatedLabel={updated}
					>
						{myTasks.total === 0 ? (
							<EmptyState>No follow-up tasks right now.</EmptyState>
						) : (
							<p>
								<span className="font-bold font-heading text-3xl">
									{myTasks.total}
								</span>{" "}
								{myTasks.total === 1 ? "task" : "tasks"}
								{myTasks.overdue > 0 ? `, ${myTasks.overdue} overdue` : ""}.
							</p>
						)}
					</DashboardCard>
				) : null}

				{user.personId ? (
					<DashboardCard
						title="My profile"
						icon={UserRound}
						tone="sage"
						href={`/people/${user.personId}`}
						updatedLabel={updated}
					>
						<p className="text-muted-foreground">
							Keep your contact info up to date so we can stay in touch.
						</p>
					</DashboardCard>
				) : null}
			</div>
		</div>
	);
}
