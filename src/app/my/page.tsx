// Members app — Home (docs/07 § 33, § 49, § 50). Laid out like a streaming
// app: the church's name, a row of round buttons (Watch, Invite, Prayer,
// Check-in), a big "latest message" card, the prayer group, a swipe row of
// quick links (prayer, Sunday, connect card, merch, facility rental), then
// swipe rows for
// upcoming events & sign-ups and past sermons. Groups, Serving and Giving
// have their own tabs; anything you need to answer (serving) shows here too.
// On iPad and computer screens (§ 84) the latest message and the featured
// prayer group sit side by side and the swipe rows become grids.

import {
	Building2,
	CirclePlay,
	ClipboardList,
	Clock,
	HandHeart,
	MapPin,
	Play,
	ScanLine,
	Shirt,
	UserPlus,
} from "lucide-react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { churchLink } from "@/lib/church-links";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrls } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { describeTiming } from "@/modules/calendar/timing";
import { AssignmentList } from "@/modules/congregation/components/assignment-list";
import { ChurchChatCard } from "@/modules/congregation/components/church-chat-card";
import {
	Badge,
	EventCard,
	EventRow,
	Section,
} from "@/modules/congregation/components/ui";
import { listChurchChats } from "@/modules/groups/chat-queries";
import { getSermons } from "@/modules/media/sermons";
import {
	bestThumbnail,
	bestThumbnails,
	thumbUrl,
} from "@/modules/media/thumbnail";
import { isVideoId } from "@/modules/media/youtube";
import { listRegistrations } from "@/modules/registrations/queries";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";
import { listPublicEvents } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600 * 1000;
const DIRECTIONS = `https://maps.apple.com/?q=${encodeURIComponent(`${CHURCH_INFO.address}, TX`)}`;

// Swipe rows on a phone; a grid on iPad and computer screens (§ 84).
const WIDE_GRID =
	"-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:gap-4 md:overflow-visible md:px-0";

const PILL =
	"inline-flex h-12 shrink-0 items-center gap-2.5 rounded-full bg-card px-5 font-bold font-heading text-base shadow-sm ring-1 ring-border transition hover:bg-accent";

export default async function CongregationHome() {
	const user = await getCurrentUser();
	const now = new Date();
	const [registrations, assignments, upcoming, { timezone }, sermons, chats] =
		await Promise.all([
			listRegistrations(user, now),
			user.personId ? listMyAssignments(user) : [],
			listPublicEvents(now, new Date(now.getTime() + 42 * DAY), { take: 10 }),
			getChurchPlace(),
			getSermons(),
			listChurchChats(user, now),
		]);
	const videos = sermons.videos.filter((v) => isVideoId(v.id));
	const latest = videos[0] ?? null;
	const past = videos.slice(1, 9);
	const mine = registrations.filter((r) => r.mineCount > 0).slice(0, 3);
	const serving = assignments.filter((a) => a.status !== "declined");
	const [pictures, latestThumb, pastThumbs] = await Promise.all([
		signedImageUrls([
			...upcoming.map((e) => e.imageKey),
			...mine.map((r) => r.imageKey),
		]),
		latest ? bestThumbnail(latest.id, "maxresdefault") : null,
		bestThumbnails(
			past.map((v) => v.id),
			"sddefault",
		),
	]);
	const pic = (key: string | null) => (key ? pictures.get(key) : null);
	const links = [
		{
			href: churchLink("CONNECT_CARD_URL"),
			title: "Connect card",
			text: "New here? Tell us about you.",
			icon: ClipboardList,
			chip: "bg-hc-coral text-hc-deep",
		},
		{
			href: churchLink("MERCH_URL"),
			title: "Heart City merch",
			text: "Shirts, hats and more.",
			icon: Shirt,
			chip: "bg-hc-deep text-hc-teal dark:bg-hc-teal dark:text-hc-deep",
		},
		{
			// Our own request form (docs/07 § 52) unless Vercel points elsewhere.
			href: churchLink("FACILITY_RENTAL_URL") ?? "/rent",
			title: "Rent our building",
			text: "Ask about using our space.",
			icon: Building2,
			chip: "bg-hc-plum text-white",
		},
	].filter((l): l is typeof l & { href: string } => !!l.href);

	return (
		<div className="flex flex-col gap-8">
			<header className="flex flex-col gap-4">
				<h1 className="font-extrabold font-heading text-[clamp(1.75rem,8vw,3rem)] leading-none tracking-tight">
					<span className="text-hc-accent">my.</span>heartcitychurch
				</h1>
				<nav
					aria-label="Quick actions"
					className="hc-scroll-row -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1"
				>
					<Link href="/my/media" className={PILL}>
						<CirclePlay className="size-5" aria-hidden="true" />
						Watch
					</Link>
					<Link href="/my/invite" className={PILL}>
						<UserPlus className="size-5" aria-hidden="true" />
						Invite
					</Link>
					<Link href="/my/prayer" className={PILL}>
						<HandHeart className="size-5" aria-hidden="true" />
						Prayer
					</Link>
					<Link href="/my/check-in" className={PILL}>
						<ScanLine className="size-5" aria-hidden="true" />
						Check-in
					</Link>
				</nav>
			</header>

			<div
				className={`grid gap-6 lg:items-stretch ${chats.length > 0 ? "lg:grid-cols-[3fr_2fr]" : ""}`}
			>
				{latest ? (
					<Link
						href={`/my/media/${latest.id}`}
						className="hc-card group block p-3 transition hover:-translate-y-0.5 sm:p-4"
					>
						<span className="relative block aspect-video overflow-hidden rounded-2xl bg-hc-deep">
							{/* biome-ignore lint/performance/noImgElement: YouTube's thumbnail CDN */}
							<img
								src={latestThumb ?? thumbUrl(latest.id, "hqdefault")}
								alt=""
								className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105"
							/>
							<span className="absolute right-3 bottom-3 flex h-11 items-center gap-1.5 rounded-full bg-hc-coral px-4 font-bold font-heading text-hc-deep text-sm shadow-lg">
								<Play className="size-4 fill-current" aria-hidden="true" />
								Watch
							</span>
						</span>
						<span className="block px-2 pt-4 pb-2">
							<span className="block font-extrabold font-heading text-3xl leading-tight tracking-tight">
								Latest <span className="text-hc-coral">message</span>
							</span>
							<span className="mt-1.5 block text-muted-foreground">
								{latest.title}
							</span>
						</span>
					</Link>
				) : (
					<section className="hc-card p-5">
						<p className="font-extrabold font-heading text-3xl leading-tight tracking-tight">
							Join us <span className="text-hc-coral">this Sunday</span>
						</p>
						<p className="mt-1.5 text-muted-foreground">
							{CHURCH_INFO.serviceTimes} · {CHURCH_INFO.address}, TX
						</p>
					</section>
				)}

				{chats.length > 0 ? (
					<div className="flex flex-col gap-6">
						{chats.map((c) => (
							<ChurchChatCard key={c.groupId} chat={c} />
						))}
					</div>
				) : null}
			</div>

			<ul
				className={`hc-scroll-row ${WIDE_GRID} md:grid-cols-2 lg:grid-cols-3`}
			>
				<li className="w-[82%] max-w-sm shrink-0 md:w-auto md:max-w-none">
					<Link
						href="/my/prayer"
						className="hc-card flex h-full items-center gap-4 p-4 transition hover:bg-accent"
					>
						<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-hc-sun text-hc-deep">
							<HandHeart className="size-7" aria-hidden="true" />
						</span>
						<span className="min-w-0">
							<span className="block font-extrabold font-heading text-lg">
								Ask for prayer
							</span>
							<span className="block text-muted-foreground text-sm">
								We&rsquo;d love to pray with you.
							</span>
						</span>
					</Link>
				</li>
				<li className="w-[82%] max-w-sm shrink-0 md:w-auto md:max-w-none">
					<a
						href={DIRECTIONS}
						target="_blank"
						rel="noopener noreferrer"
						className="hc-card flex h-full items-center gap-4 p-4 transition hover:bg-accent"
					>
						<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-hc-teal text-white">
							<Clock className="size-7" aria-hidden="true" />
						</span>
						<span className="min-w-0">
							<span className="block font-extrabold font-heading text-lg">
								{CHURCH_INFO.serviceTimes}
							</span>
							<span className="flex items-center gap-1 text-muted-foreground text-sm">
								<MapPin className="size-3.5 shrink-0" aria-hidden="true" />
								<span className="truncate">
									{CHURCH_INFO.address} · Directions
								</span>
							</span>
						</span>
					</a>
				</li>
				{links.map(({ href, title, text, icon: Icon, chip }) => (
					<li
						key={title}
						className="w-[82%] max-w-sm shrink-0 md:w-auto md:max-w-none"
					>
						<a
							href={href}
							{...(href.startsWith("/")
								? {}
								: { target: "_blank", rel: "noopener noreferrer" })}
							className="hc-card flex h-full items-center gap-4 p-4 transition hover:bg-accent"
						>
							<span
								className={`flex size-14 shrink-0 items-center justify-center rounded-full ${chip}`}
							>
								<Icon className="size-7" aria-hidden="true" />
							</span>
							<span className="min-w-0">
								<span className="block font-extrabold font-heading text-lg">
									{title}
								</span>
								<span className="block text-muted-foreground text-sm">
									{text}
								</span>
							</span>
						</a>
					</li>
				))}
			</ul>

			{serving.length > 0 ? (
				<Section title="You're serving" href="/my/serving">
					<div className="hc-card p-4">
						<AssignmentList rows={serving.slice(0, 2)} />
					</div>
				</Section>
			) : null}

			<Section title="Upcoming events" href="/my/events" linkLabel="Calendar">
				{upcoming.length > 0 ? (
					<ul
						className={`hc-scroll-row pb-2 ${WIDE_GRID} md:grid-cols-3 lg:grid-cols-4`}
					>
						{upcoming.map((e) => (
							<li key={e.id} className="w-64 shrink-0 md:w-auto">
								<EventCard
									href={`/my/events/${e.id}`}
									imageUrl={pic(e.imageKey)}
									color={e.color}
									name={e.name}
									date={e.startsAt < now ? now : e.startsAt}
									timezone={timezone}
									meta={describeTiming(e, timezone)}
									badge={
										e.registrationId ? (
											<Badge tone="coral">Sign up</Badge>
										) : null
									}
								/>
							</li>
						))}
					</ul>
				) : (
					<p className="hc-card p-4 text-muted-foreground text-sm">
						Nothing on the calendar for the next few weeks yet.
					</p>
				)}
			</Section>

			{mine.length > 0 ? (
				<Section title="Your sign-ups">
					<ul className="flex flex-col gap-2">
						{mine.map((r) => (
							<li key={r.id}>
								<EventRow
									href={`/my/signups/${r.id}`}
									imageUrl={pic(r.imageKey)}
									color={r.color}
									name={r.eventName}
									date={r.startsAt}
									timezone={timezone}
									meta={
										r.startsAt
											? formatInCampusTz(
													r.startsAt,
													timezone,
													r.allDay ? "date" : "datetime",
												).replace(/, \d{4}/, "")
											: undefined
									}
									badge={
										<Badge tone="teal">
											{r.mineCount === 1 ? "You're in" : `${r.mineCount} in`}
										</Badge>
									}
								/>
							</li>
						))}
					</ul>
				</Section>
			) : null}

			{past.length > 0 ? (
				<Section title="Past sermons" href="/my/media">
					<ul
						className={`hc-scroll-row pb-2 ${WIDE_GRID} md:grid-cols-3 lg:grid-cols-4`}
					>
						{past.map((v) => (
							<li key={v.id} className="w-60 shrink-0 md:w-auto">
								<Link
									href={`/my/media/${v.id}`}
									className="group flex flex-col gap-2"
								>
									<span className="relative block aspect-video overflow-hidden rounded-2xl bg-hc-deep">
										{/* biome-ignore lint/performance/noImgElement: YouTube's thumbnail CDN */}
										<img
											src={pastThumbs.get(v.id) ?? thumbUrl(v.id, "hqdefault")}
											alt=""
											loading="lazy"
											className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105"
										/>
									</span>
									<span className="line-clamp-2 font-bold font-heading text-sm leading-snug">
										{v.title}
									</span>
									<span className="text-muted-foreground text-xs">
										{formatInCampusTz(v.publishedAt, timezone, "date")}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			) : null}
		</div>
	);
}
