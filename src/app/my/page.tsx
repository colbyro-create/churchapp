// Congregation app — Home: greeting + quick links (Give, Watch, Events,
// Serve), your sign-ups, serving, coming up, groups.

import {
	CalendarDays,
	ChevronRight,
	HandCoins,
	HandHeart,
	MonitorPlay,
	Ticket,
	Users,
} from "lucide-react";
import Link from "next/link";
import { DashboardCard, EmptyState } from "@/components/shell/dashboard-card";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { AssignmentList } from "@/modules/congregation/components/assignment-list";
import { VideoThumb } from "@/modules/media/components/video-player";
import { getSermons } from "@/modules/media/sermons";
import { listRegistrations } from "@/modules/registrations/queries";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";
import { listPublicEvents } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600 * 1000;

const QUICK = [
	{
		href: "/my/giving",
		label: "Give",
		icon: HandCoins,
		cls: "bg-hc-sun text-hc-deep",
	},
	{
		href: "/my/media",
		label: "Watch",
		icon: MonitorPlay,
		cls: "bg-hc-coral text-hc-deep",
	},
	{
		href: "/my/events",
		label: "Events",
		icon: CalendarDays,
		cls: "bg-hc-teal text-hc-deep",
	},
	{
		href: "/my/serving",
		label: "Serve",
		icon: HandHeart,
		cls: "bg-white/15 text-white ring-1 ring-white/25",
	},
];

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
	const [registrations, assignments, upcoming, { timezone }, sermons] =
		await Promise.all([
			listRegistrations(user, now),
			user.personId ? listMyAssignments(user) : [],
			listPublicEvents(now, new Date(now.getTime() + 21 * DAY), { take: 5 }),
			getChurchPlace(),
			getSermons(),
		]);
	const latest = sermons.videos[0] ?? null;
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
				<nav
					aria-label="Quick links"
					className="mt-5 grid grid-cols-4 gap-2 sm:flex sm:flex-wrap"
				>
					{QUICK.map((q) => (
						<Link
							key={q.href}
							href={q.href}
							className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-2.5 font-bold font-heading text-xs shadow-sm hover:brightness-105 sm:h-10 sm:flex-row sm:rounded-full sm:px-4 sm:py-0 sm:text-sm ${q.cls}`}
						>
							<q.icon className="size-5 sm:size-4" aria-hidden="true" />
							{q.label}
						</Link>
					))}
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
				{latest ? (
					<DashboardCard
						title="Latest message"
						icon={MonitorPlay}
						tone="lagoon"
						href="/my/media"
					>
						<Link
							href={`/my/media/${latest.id}`}
							className="flex flex-col gap-2 hover:opacity-90"
						>
							<VideoThumb id={latest.id} />
							<span className="font-bold font-heading">{latest.title}</span>
							<span className="text-muted-foreground text-xs">
								{formatInCampusTz(latest.publishedAt, timezone, "long").replace(
									/ at .*/,
									"",
								)}
							</span>
						</Link>
					</DashboardCard>
				) : null}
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
					<DashboardCard
						title="Serving"
						icon={HandHeart}
						tone="teal"
						href="/my/serving"
					>
						<AssignmentList rows={serving.slice(0, 3)} />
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

				<DashboardCard
					title="Groups"
					icon={Users}
					tone="plum"
					href="/my/groups"
				>
					<p className="text-sm">Find a group to grow with during the week.</p>
					<span className="mt-2 inline-block rounded-full bg-muted px-2.5 py-0.5 font-medium text-muted-foreground text-xs">
						Coming soon
					</span>
				</DashboardCard>
			</div>
		</div>
	);
}
