// Congregation app — Home: greeting, your sign-ups, serving, coming up.

import {
	CalendarClock,
	CalendarDays,
	ChevronRight,
	Ticket,
	UsersRound,
} from "lucide-react";
import Link from "next/link";
import { DashboardCard, EmptyState } from "@/components/shell/dashboard-card";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { listRegistrations } from "@/modules/registrations/queries";
import { respondToAssignmentFormAction } from "@/modules/service-planning/assignments/actions";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";
import { listPublicEvents } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600 * 1000;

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

export default async function CongregationHome() {
	const user = await getCurrentUser();
	const now = new Date();
	const [registrations, assignments, upcoming, { timezone }] =
		await Promise.all([
			listRegistrations(user, now),
			user.personId ? listMyAssignments(user) : [],
			listPublicEvents(now, new Date(now.getTime() + 21 * DAY), { take: 5 }),
			getChurchPlace(),
		]);
	const mine = registrations.filter((r) => r.mineCount > 0);
	const open = registrations.filter((r) => r.window.open && r.mineCount === 0);
	const serving = assignments.filter((a) => a.status !== "declined");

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
				<nav aria-label="Quick links" className="mt-5 flex flex-wrap gap-2">
					<Link
						href="/my/events"
						className="inline-flex h-10 items-center gap-2 rounded-full bg-hc-teal px-4 font-bold font-heading text-hc-deep text-sm shadow-sm hover:brightness-105"
					>
						<CalendarDays className="size-4" aria-hidden="true" /> Events
					</Link>
					<Link
						href="/my/family"
						className="inline-flex h-10 items-center gap-2 rounded-full bg-hc-sun px-4 font-bold font-heading text-hc-deep text-sm shadow-sm hover:brightness-105"
					>
						<UsersRound className="size-4" aria-hidden="true" /> My family
					</Link>
				</nav>
			</section>

			{!user.personId ? (
				<p className="rounded-2xl bg-muted p-4 text-sm">
					Welcome! Your account isn&rsquo;t linked to your church record yet, so
					sign-ups and your family won&rsquo;t show here. The church office can
					link it for you.
				</p>
			) : null}

			<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
				<DashboardCard title="Your sign-ups" icon={Ticket} tone="coral">
					{mine.length === 0 && open.length === 0 ? (
						<EmptyState>
							Nothing to sign up for right now. When something opens, it shows
							up here.
						</EmptyState>
					) : (
						<ul className="flex flex-col divide-y">
							{[...mine, ...open].slice(0, 5).map((r) => (
								<li key={r.id}>
									<Link
										href={`/my/signups/${r.id}`}
										className="flex items-center gap-3 py-2.5 hover:underline"
									>
										<span
											aria-hidden="true"
											className="size-2.5 shrink-0 rounded-full"
											style={{ background: r.color }}
										/>
										<span className="min-w-0 flex-1">
											<span className="block truncate font-semibold">
												{r.eventName}
											</span>
											<span className="text-muted-foreground text-xs">
												{formatInCampusTz(r.startsAt, timezone, "long").replace(
													/ at .*/,
													"",
												)}
											</span>
										</span>
										{r.mineCount > 0 ? (
											<span className="shrink-0 rounded-full bg-hc-teal/15 px-2 py-0.5 font-medium text-hc-teal-dark text-xs dark:text-hc-teal">
												{r.mineCount === 1 ? "You're in" : `${r.mineCount} in`}
											</span>
										) : (
											<span className="shrink-0 rounded-full bg-hc-coral/20 px-2 py-0.5 font-medium text-xs">
												Open
											</span>
										)}
									</Link>
								</li>
							))}
						</ul>
					)}
				</DashboardCard>

				{serving.length > 0 ? (
					<DashboardCard title="Serving" icon={CalendarClock} tone="teal">
						<ul className="flex flex-col divide-y">
							{serving.slice(0, 4).map((a) => (
								<li key={a.id} className="flex flex-col gap-2 py-3 first:pt-0">
									<div>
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
									) : (
										<span className="w-fit rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-700 text-xs dark:text-emerald-400">
											Confirmed
										</span>
									)}
								</li>
							))}
						</ul>
					</DashboardCard>
				) : null}

				<DashboardCard
					title="Coming up"
					icon={CalendarDays}
					tone="sun"
					href="/my/events"
				>
					{upcoming.length === 0 ? (
						<EmptyState>No events posted for the next few weeks.</EmptyState>
					) : (
						<ul className="flex flex-col divide-y">
							{upcoming.map((e) => (
								<li key={e.id}>
									<Link
										href={`/my/events/${e.id}`}
										className="flex items-center gap-3 py-2.5 hover:underline"
									>
										<span
											aria-hidden="true"
											className="size-2.5 shrink-0 rounded-full"
											style={{ background: e.color }}
										/>
										<span className="min-w-0 flex-1">
											<span className="block truncate font-semibold">
												{e.name}
											</span>
											<span className="text-muted-foreground text-xs">
												{formatInCampusTz(e.startsAt, timezone, "long").replace(
													/ at .*/,
													"",
												)}{" "}
												· {describeTiming(e, timezone)}
											</span>
										</span>
										<ChevronRight
											className="size-4 shrink-0 text-muted-foreground"
											aria-hidden="true"
										/>
									</Link>
								</li>
							))}
						</ul>
					)}
				</DashboardCard>
			</div>
		</div>
	);
}
