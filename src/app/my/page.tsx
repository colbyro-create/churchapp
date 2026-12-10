// Congregation app — Home (docs/07 § 33, § 35). Warm and simple, like the
// website: greeting, the latest message as a big picture card, four quick
// tiles (Give, Sermons, Events, Groups), coming up, your sign-ups, serving,
// and Sunday service info.

import {
	CalendarDays,
	CirclePlay,
	Clock,
	HandCoins,
	MapPin,
	Play,
	Users,
} from "lucide-react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { givingUrl } from "@/lib/giving";
import { getChurchPlace } from "@/modules/calendar/queries";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { describeTiming } from "@/modules/calendar/timing";
import { AssignmentList } from "@/modules/congregation/components/assignment-list";
import {
	Badge,
	DateBlock,
	Section,
	Tile,
} from "@/modules/congregation/components/ui";
import { getSermons } from "@/modules/media/sermons";
import { isVideoId } from "@/modules/media/youtube";
import { listRegistrations } from "@/modules/registrations/queries";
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
	const [registrations, assignments, upcoming, { timezone }, sermons] =
		await Promise.all([
			listRegistrations(user, now),
			user.personId ? listMyAssignments(user) : [],
			listPublicEvents(now, new Date(now.getTime() + 21 * DAY), { take: 8 }),
			getChurchPlace(),
			getSermons(),
		]);
	const latest = sermons.videos[0] ?? null;
	const mine = registrations.filter((r) => r.mineCount > 0);
	const open = registrations.filter((r) => r.window.open && r.mineCount === 0);
	const signups = [...mine, ...open].slice(0, 4);
	const serving = assignments.filter((a) => a.status !== "declined");
	const give = givingUrl();

	return (
		<div className="flex flex-col gap-7">
			<header>
				<p className="font-serif text-hc-teal-dark text-lg italic">
					{greeting(now)},
				</p>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					{user.firstName || "friend"}
				</h1>
			</header>

			{!user.personId ? (
				<p className="hc-card p-4 text-sm">
					Welcome! Your account isn&rsquo;t linked to your church record yet, so
					sign-ups and your family won&rsquo;t show here. The church office can
					link it for you.
				</p>
			) : null}

			{latest && isVideoId(latest.id) ? (
				<Link
					href={`/my/media/${latest.id}`}
					className="group relative block aspect-[16/10] overflow-hidden rounded-3xl bg-hc-deep shadow-xl sm:aspect-[16/8]"
				>
					{/* biome-ignore lint/performance/noImgElement: YouTube's thumbnail CDN */}
					<img
						src={`https://i.ytimg.com/vi/${latest.id}/hqdefault.jpg`}
						alt=""
						className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105"
					/>
					<span
						aria-hidden="true"
						className="absolute inset-0 bg-gradient-to-t from-hc-deep via-hc-deep/55 to-transparent"
					/>
					<span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5 text-white">
						<span className="min-w-0">
							<span className="font-bold font-heading text-hc-sun text-xs uppercase tracking-widest">
								Latest message
							</span>
							<span className="mt-1 block font-extrabold font-heading text-2xl leading-tight">
								{latest.title}
							</span>
						</span>
						<span className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-hc-coral px-4 font-bold font-heading text-hc-deep text-sm shadow-lg">
							<Play className="size-4 fill-current" aria-hidden="true" />
							Watch
						</span>
					</span>
				</Link>
			) : null}

			<nav aria-label="Quick links" className="grid grid-cols-2 gap-3">
				<Tile
					href={give ?? "/my/giving"}
					external={Boolean(give)}
					icon={HandCoins}
					title="Give"
					subtitle="Tithes & offerings"
					chip="bg-hc-sun text-hc-deep"
				/>
				<Tile
					href="/my/media"
					icon={CirclePlay}
					title="Sermons"
					subtitle="Watch & listen"
					chip="bg-hc-coral text-white"
				/>
				<Tile
					href="/my/events"
					icon={CalendarDays}
					title="Events"
					subtitle="Calendar & sign-ups"
					chip="bg-hc-teal text-white"
				/>
				<Tile
					href="/my/groups"
					icon={Users}
					title="Groups"
					subtitle="Find your people"
					chip="bg-hc-deep text-white"
				/>
			</nav>

			{upcoming.length > 0 ? (
				<Section title="Coming up" href="/my/events">
					<ul className="hc-scroll-row -mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
						{upcoming.map((e) => (
							<li key={e.id} className="w-60 shrink-0">
								<Link
									href={`/my/events/${e.id}`}
									className="hc-card flex h-full gap-3 p-3 transition hover:shadow-lg"
								>
									<DateBlock
										date={e.startsAt < now ? now : e.startsAt}
										timezone={timezone}
										color={e.color}
									/>
									<span className="min-w-0 flex-1">
										<span className="line-clamp-2 font-bold font-heading text-sm leading-snug">
											{e.name}
										</span>
										<span className="mt-0.5 block text-muted-foreground text-xs">
											{describeTiming(e, timezone)}
										</span>
										{e.registrationId ? (
											<span className="mt-1.5 inline-block">
												<Badge tone="coral">Sign-ups open</Badge>
											</span>
										) : null}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			) : null}

			{signups.length > 0 ? (
				<Section title="Your sign-ups" href="/my/events">
					<ul className="hc-card divide-y divide-border overflow-hidden">
						{signups.map((r) => (
							<li key={r.id}>
								<Link
									href={`/my/signups/${r.id}`}
									className="flex items-center gap-3 p-3 hover:bg-muted/60"
								>
									<DateBlock
										date={r.startsAt}
										timezone={timezone}
										color={r.color}
									/>
									<span className="min-w-0 flex-1 truncate font-bold font-heading text-sm">
										{r.eventName}
									</span>
									{r.mineCount > 0 ? (
										<Badge tone="teal">
											{r.mineCount === 1 ? "You're in" : `${r.mineCount} in`}
										</Badge>
									) : (
										<Badge tone="coral">Sign up</Badge>
									)}
								</Link>
							</li>
						))}
					</ul>
				</Section>
			) : null}

			{serving.length > 0 ? (
				<Section title="Serving" href="/my/serving">
					<div className="hc-card p-4">
						<AssignmentList rows={serving.slice(0, 3)} />
					</div>
				</Section>
			) : null}

			<section className="hc-card overflow-hidden">
				<div className="h-1.5 bg-hc-teal" aria-hidden="true" />
				<div className="flex flex-col gap-2 p-5">
					<p className="font-extrabold font-heading text-xl">
						Join us this Sunday
					</p>
					<p className="flex items-center gap-2 text-sm">
						<Clock
							className="size-4 shrink-0 text-hc-teal-dark"
							aria-hidden="true"
						/>
						{CHURCH_INFO.serviceTimes}
					</p>
					<p className="flex items-center gap-2 text-sm">
						<MapPin
							className="size-4 shrink-0 text-hc-teal-dark"
							aria-hidden="true"
						/>
						{CHURCH_INFO.address}, TX
					</p>
					<a
						href={`https://maps.apple.com/?q=${encodeURIComponent(`${CHURCH_INFO.address}, TX`)}`}
						target="_blank"
						rel="noopener noreferrer"
						className="mt-2 inline-flex h-10 w-fit items-center rounded-xl bg-hc-deep px-4 font-bold font-heading text-sm text-white hover:bg-hc-deep/90"
					>
						Directions
					</a>
				</div>
			</section>
		</div>
	);
}
