import {
	Cake,
	CalendarClock,
	ClipboardList,
	Music,
	UserPlus,
	UserRound,
} from "lucide-react";
import Link from "next/link";
import { DashboardCard, EmptyState } from "@/components/shell/dashboard-card";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { formatUpcomingDay } from "@/modules/dashboard/dates";
import {
	listNewProfiles,
	listPlansForecast,
	listUpcomingBirthdays,
} from "@/modules/dashboard/queries";
import { respondToAssignmentFormAction } from "@/modules/service-planning/assignments/actions";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";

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

	const [myAssignments, birthdays, newProfiles, forecast] = await Promise.all([
		listMyAssignments(user),
		seesPeople ? listUpcomingBirthdays(user, { today: now }) : null,
		seesPeople ? listNewProfiles(user, { today: now }) : null,
		seesPlans ? listPlansForecast(user, { today: now }) : null,
	]);
	const updated = `Updated ${now.toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		timeZone: "America/Chicago",
	})}`;

	return (
		<div className="flex flex-col gap-6">
			<div>
				<p className="text-muted-foreground text-sm">{greeting(now)},</p>
				<p className="font-extrabold font-heading text-2xl tracking-tight sm:text-3xl">
					{user.firstName || "friend"}
				</p>
			</div>

			<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
				<DashboardCard
					title="My schedule"
					icon={CalendarClock}
					chip="bg-hc-teal text-white"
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

				{leader && birthdays ? (
					<DashboardCard
						title="Birthdays"
						icon={Cake}
						chip="bg-hc-sun text-hc-deep"
						updatedLabel={updated}
					>
						{birthdays.length === 0 ? (
							<EmptyState>No birthdays in the next 30 days.</EmptyState>
						) : (
							<ul className="flex flex-col gap-2.5">
								{birthdays.map((b) => (
									<li key={b.personId} className="flex items-center gap-2">
										<Link
											href={`/people/${b.personId}`}
											className="min-w-0 flex-1 truncate font-medium hover:underline"
										>
											{b.name}
										</Link>
										<span className="shrink-0 text-muted-foreground text-xs">
											{formatUpcomingDay(b.daysAway, now)}
										</span>
									</li>
								))}
							</ul>
						)}
						<p className="mt-3 text-muted-foreground text-xs">
							Anniversaries will appear here once profiles include them.
						</p>
					</DashboardCard>
				) : null}

				{leader && newProfiles ? (
					<DashboardCard
						title="New profiles"
						icon={UserPlus}
						chip="bg-hc-coral text-white"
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
						chip="bg-hc-teal-dark text-white"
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

				{leader ? (
					<DashboardCard
						title="Workflows"
						icon={ClipboardList}
						chip="bg-violet-500 text-white"
						updatedLabel="Coming soon"
					>
						<EmptyState>
							Follow-up workflows for new guests and prayer requests are coming
							soon.
						</EmptyState>
					</DashboardCard>
				) : null}

				{user.personId ? (
					<DashboardCard
						title="My profile"
						icon={UserRound}
						chip="bg-slate-500 text-white"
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
