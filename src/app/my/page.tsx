// Members app — Home (docs/07 § 33, § 49, § 85, § 90). "This Sunday
// first": the Sunday card (next service, series, countdown; Watch live ·
// Serve · Check kids in) over the church's photo or silent video, then
// "Your week" (your serving, groups and sign-ups for the next 7 days), the
// swipe row of quick links (prayer, Sunday, invite, connect card, merch,
// rental), Featured (§ 85), the prayer group and the latest message (See
// all → every sermon). Groups, Serving and Giving have their own tabs.
// On iPad and computer screens (§ 84) the swipe rows become grids.

import {
	Building2,
	ClipboardList,
	Clock,
	HandHeart,
	MapPin,
	Play,
	Shirt,
	UserPlus,
} from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { churchLink } from "@/lib/church-links";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl, signedImageUrls } from "@/lib/storage/image-url";
import { signDownload } from "@/lib/storage/s3";
import { getChurchPlace } from "@/modules/calendar/queries";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { describeTiming } from "@/modules/calendar/timing";
import { ChurchChatCard } from "@/modules/congregation/components/church-chat-card";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import {
	GLASS,
	SundayCard,
} from "@/modules/congregation/components/sunday-card";
import {
	Badge,
	EventCard,
	Section,
} from "@/modules/congregation/components/ui";
import { YourWeek } from "@/modules/congregation/components/your-week";
import { pickFeatured } from "@/modules/congregation/featured";
import {
	getHomeHero,
	getMyWeek,
	getNextService,
} from "@/modules/congregation/home-queries";
import {
	dayShort,
	heroVideoType,
	serviceDayLabel,
	serviceTime,
} from "@/modules/congregation/home-rules";
import { needsWelcome } from "@/modules/congregation/welcome";
import { finishWelcomeFormAction } from "@/modules/congregation/welcome-actions";
import { listChurchChats } from "@/modules/groups/chat-queries";
import { InviteButton } from "@/modules/invites/components/invite-button";
import { memberInvite } from "@/modules/invites/links";
import { INVITE_KICKER } from "@/modules/invites/rules";
import { getLatestSermon } from "@/modules/media/queries";
import { kickSermonSync } from "@/modules/media/sync";
import { bestThumbnail, thumbUrl } from "@/modules/media/thumbnail";
import { AnnouncementCard } from "@/modules/pages/components/page-view";
import { listHomeAnnouncements } from "@/modules/pages/queries";
import { listRegistrations } from "@/modules/registrations/queries";
import { listPublicEvents } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600 * 1000;
const DIRECTIONS = `https://maps.apple.com/?q=${encodeURIComponent(`${CHURCH_INFO.address}, TX`)}`;

// Swipe rows on a phone; a grid on iPad and computer screens (§ 84).
const WIDE_GRID =
	"-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:gap-4 md:overflow-visible md:px-0";

/** A signed link for the Sunday video (an hour, so the loop keeps playing). */
async function videoLink(key: string | null): Promise<string | null> {
	if (!key) return null;
	try {
		return await signDownload(key, 3600);
	} catch {
		return null;
	}
}

export default async function CongregationHome() {
	const user = await getCurrentUser();
	const now = new Date();
	const saveData = (await headers()).get("save-data") === "on";
	const { timezone } = await getChurchPlace();
	// The sermon feed and prayer group stream in below (docs/07 § 100), so
	// the Sunday card and your week show without waiting for YouTube.
	const [registrations, featuredEvents, service, hero, welcome, news] =
		await Promise.all([
			listRegistrations(user, now),
			listPublicEvents(now, new Date(now.getTime() + 365 * DAY), {
				featured: true,
				take: 100,
			}),
			getNextService(now, timezone),
			getHomeHero(),
			needsWelcome(user),
			listHomeAnnouncements(now),
		]);
	const featured = pickFeatured(featuredEvents, registrations, now);
	const [pictures, week, heroImage, heroVideo, sundayInvite] =
		await Promise.all([
			signedImageUrls([
				...featured.map((f) => f.imageKey),
				...news.map((n) => n.imageKey),
			]),
			getMyWeek(user, registrations, timezone, now),
			signedImageUrl(hero.imageKey),
			saveData ? null : videoLink(hero.videoKey),
			memberInvite("sunday", service.planId ?? "next"),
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
		<div className="hc-home flex flex-col gap-8">
			<h1 className="sr-only">Heart City Church</h1>
			<SundayCard
				service={service}
				dayLabel={serviceDayLabel(service.startsAt, now, timezone)}
				time={serviceTime(service.startsAt, timezone)}
				imageUrl={heroImage}
				videoUrl={heroVideo}
				videoType={hero.videoKey ? heroVideoType(hero.videoKey) : null}
				focus={{ x: hero.focusX, y: hero.focusY }}
				invite={
					<InviteButton
						{...sundayInvite}
						title="Join us Sunday"
						kicker={INVITE_KICKER.sunday}
						detail={`${serviceDayLabel(service.startsAt, now, timezone)} · ${serviceTime(service.startsAt, timezone)}`}
						label="Invite"
						className={GLASS}
					/>
				}
			/>

			{!user.personId && can(user, "people.create_self") ? (
				<NoRecordNotice back="/my">
					Welcome! Set up your profile so you can join groups, serve and sign up
					for events.
				</NoRecordNotice>
			) : null}

			{welcome ? (
				<section
					aria-labelledby="welcome"
					className="hc-card flex flex-col gap-3 border-2 border-hc-teal p-5"
				>
					<h2
						id="welcome"
						className="font-extrabold font-heading text-2xl tracking-tight"
					>
						Welcome to the Heart City app!
					</h2>
					<p className="text-muted-foreground">
						Three quick steps: your info, your family and app alerts. About two
						minutes.
					</p>
					<div className="flex flex-wrap gap-2">
						<Link
							href="/my/welcome"
							className="inline-flex h-12 items-center rounded-full bg-hc-teal-dark px-6 font-semibold text-white hover:bg-hc-teal-dark/90"
						>
							Get started
						</Link>
						<form action={finishWelcomeFormAction}>
							<button
								type="submit"
								className="inline-flex h-12 items-center rounded-full px-5 font-semibold text-muted-foreground hover:bg-muted"
							>
								Not now
							</button>
						</form>
					</div>
				</section>
			) : null}

			{news.length > 0 ? (
				<Section title="News" href="/my/news" linkLabel="All news">
					<ul
						className={`hc-scroll-row pb-2 ${WIDE_GRID} md:grid-cols-2 lg:grid-cols-3`}
					>
						{news.map((n) => (
							<li key={n.id} className="w-72 shrink-0 md:w-auto">
								<AnnouncementCard
									href={`/my/news/${n.slug}`}
									title={n.title}
									summary={n.summary}
									imageUrl={pic(n.imageKey) ?? null}
								/>
							</li>
						))}
					</ul>
				</Section>
			) : null}

			<YourWeek items={week} dayOf={(d) => dayShort(d, now, timezone)} />

			<section aria-label="Quick links">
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
					<li className="w-[82%] max-w-sm shrink-0 md:w-auto md:max-w-none">
						<Link
							href="/my/invite"
							className="hc-card flex h-full items-center gap-4 p-4 transition hover:bg-accent"
						>
							<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-hc-teal-dark text-white">
								<UserPlus className="size-7" aria-hidden="true" />
							</span>
							<span className="min-w-0">
								<span className="block font-extrabold font-heading text-lg">
									Invite a friend
								</span>
								<span className="block text-muted-foreground text-sm">
									Share an invite card.
								</span>
							</span>
						</Link>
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
			</section>

			{featured.length > 0 ? (
				<Section title="Featured" href="/my/events" linkLabel="All events">
					<ul
						className={`hc-scroll-row pb-2 ${WIDE_GRID} md:grid-cols-3 lg:grid-cols-4`}
					>
						{featured.map((f) => (
							<li key={f.key} className="w-64 shrink-0 md:w-auto">
								<EventCard
									href={f.href}
									imageUrl={pic(f.imageKey)}
									color={f.color}
									name={f.name}
									date={f.date}
									timezone={timezone}
									meta={
										f.event
											? describeTiming(f.event, timezone)
											: f.date
												? formatInCampusTz(
														f.date,
														timezone,
														f.allDay ? "date" : "datetime",
													).replace(/, \d{4}/, "")
												: undefined
									}
									badge={
										f.mineCount > 0 ? (
											<Badge tone="teal">
												{f.mineCount === 1 ? "You're in" : `${f.mineCount} in`}
											</Badge>
										) : f.registrationId ? (
											<Badge tone="coral">Sign up</Badge>
										) : null
									}
								/>
							</li>
						))}
					</ul>
				</Section>
			) : null}

			<Suspense fallback={null}>
				<PrayerGroups />
			</Suspense>

			<Suspense fallback={<LatestFallback />}>
				<LatestMessage />
			</Suspense>
		</div>
	);
}

async function PrayerGroups() {
	const user = await getCurrentUser();
	const chats = await listChurchChats(user, new Date());
	return chats.map((c) => <ChurchChatCard key={c.groupId} chat={c} />);
}

function LatestFallback() {
	return (
		<Section title="Latest message" href="/my/media" linkLabel="See all">
			<div className="hc-card aspect-video max-w-3xl animate-pulse" />
		</Section>
	);
}

async function LatestMessage() {
	// Newest message from YouTube, never the livestream (docs/07 § 116).
	await kickSermonSync();
	const latest = await getLatestSermon();
	const latestThumb = latest
		? await bestThumbnail(latest.id, "maxresdefault")
		: null;
	return (
		<Section title="Latest message" href="/my/media" linkLabel="See all">
			{latest ? (
				<Link
					href={`/my/media/${latest.id}`}
					className="hc-card group block max-w-3xl p-3 transition hover:-translate-y-0.5 sm:p-4"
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
					<span className="block px-2 pt-3 pb-1 font-bold font-heading text-lg leading-snug">
						{latest.title}
					</span>
				</Link>
			) : (
				<p className="hc-card p-5 text-muted-foreground">
					Sermons will show here soon.
				</p>
			)}
		</Section>
	);
}
