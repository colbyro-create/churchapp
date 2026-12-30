// Congregation app — Events (docs/07 §§ 87, 161):
// 1. The featured event as a big picture card (when one is ticked).
// 2. "You're going": your family's sign-ups as tickets.
// 3. "Sign up now": open registrations as big swipeable poster cards.
// 4. The church calendar as a full month with every event's name in its
//    day (‹ › flip months); "Add to my calendar" subscribes the phone.

import { Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { siteOrigin } from "@/lib/site-origin";
import { signedImageUrls } from "@/lib/storage/image-url";
import {
	dayOf,
	monthKey,
	monthTitle,
	parseMonth,
	shiftMonth,
	startOfDay,
	ymd,
} from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { MonthCalendar } from "@/modules/congregation/components/month-calendar";
import { Section } from "@/modules/congregation/components/ui";
import { pickFeatured } from "@/modules/congregation/featured";
import { type CalEvent, planMonth } from "@/modules/congregation/month-cal";
import {
	listRegistrations,
	type RegistrationRow,
} from "@/modules/registrations/queries";
import { listPublicEvents } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Events" };

const DAY = 24 * 3600 * 1000;
const RANGE_DAYS = 120;

function when(r: RegistrationRow, tz: string) {
	if (!r.startsAt) return null;
	return formatInCampusTz(r.startsAt, tz, r.allDay ? "date" : "datetime")
		.replace(/, \d{4}/, "")
		.replace(/^\w+, /, "");
}

function monthDay(date: Date | null, tz: string) {
	if (!date) return null;
	return {
		month: date
			.toLocaleString("en-US", { month: "short", timeZone: tz })
			.toUpperCase(),
		day: date.toLocaleString("en-US", { day: "numeric", timeZone: tz }),
	};
}

export default async function MyEventsPage({
	searchParams,
}: {
	searchParams: Promise<{ month?: string }>;
}) {
	const [user, sp] = await Promise.all([getCurrentUser(), searchParams]);
	const now = new Date();
	const { timezone } = await getChurchPlace();
	const today = dayOf(now, timezone);
	const thisYear = Number(today.slice(0, 4));
	const thisMonth = Number(today.slice(5, 7));
	const picked = parseMonth(sp.month ?? "");
	// Months before this one aren't shown (the calendar looks ahead).
	const shown =
		picked &&
		(picked.year > thisYear ||
			(picked.year === thisYear && picked.month >= thisMonth))
			? picked
			: { year: thisYear, month: thisMonth };
	const monthFrom = startOfDay(ymd(shown.year, shown.month, 1), timezone);
	const monthTo = startOfDay(ymd(shown.year, shown.month + 1, 1), timezone);
	const [events, monthEvents, registrations, origin] = await Promise.all([
		listPublicEvents(now, new Date(now.getTime() + RANGE_DAYS * DAY), {
			featured: true,
			take: 100,
		}),
		listPublicEvents(monthFrom, monthTo, { take: 500 }),
		listRegistrations(user, now),
		siteOrigin(),
	]);
	const going = registrations.filter((r) => r.mineCount > 0);
	const open = registrations.filter(
		(r) => r.mineCount === 0 && r.window.open && !r.archivedAt,
	);
	const featured = pickFeatured(events, registrations, now, 1)[0] ?? null;
	const pictures = await signedImageUrls([
		featured?.imageKey ?? null,
		...open.map((r) => r.imageKey),
	]);
	const pic = (key: string | null) =>
		key ? (pictures.get(key) ?? null) : null;
	const feed = `${origin.replace(/^https?:/, "webcal:")}/feeds/church.ics`;

	const calEvents: CalEvent[] = monthEvents.map((e) => ({
		key: e.id,
		name: e.name,
		color: e.color,
		startsAt: e.startsAt,
		endsAt: e.endsAt,
		allDay: e.allDay,
		signup: Boolean(e.registrationId),
		href: e.registrationId
			? `/my/signups/${e.registrationId}`
			: `/my/events/${e.id}`,
	}));
	const weeks = planMonth(shown.year, shown.month, calEvents, timezone);
	const isThisMonth = shown.year === thisYear && shown.month === thisMonth;
	const prev = shiftMonth(shown.year, shown.month, -1);
	const next = shiftMonth(shown.year, shown.month, 1);
	const monthHref = (y: number, m: number) =>
		`/my/events?month=${monthKey(y, m)}#calendar`;
	const featuredImg = featured ? pic(featured.imageKey) : null;

	return (
		<main className="flex flex-col gap-8">
			{/* 1 — Featured */}
			{featured ? (
				<Link
					href={featured.href}
					className="group relative -mx-4 block overflow-hidden bg-hc-deep text-white sm:-mx-6 md:mx-0 md:rounded-[2rem]"
				>
					<span
						className="relative block aspect-[16/10] overflow-hidden md:aspect-[21/9]"
						style={{
							background: `linear-gradient(135deg, ${featured.color}, #0b2e36)`,
						}}
					>
						{featuredImg ? (
							// biome-ignore lint/performance/noImgElement: signed storage link
							<img
								src={featuredImg}
								alt=""
								className="absolute inset-0 size-full object-cover transition group-hover:scale-[1.02]"
							/>
						) : null}
						<span
							aria-hidden="true"
							className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
						/>
						<span className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-5 md:p-8">
							<span className="font-bold font-heading text-[11px] text-hc-sun uppercase tracking-[0.18em]">
								Featured
							</span>
							<span className="font-extrabold font-heading text-[clamp(1.75rem,7vw,3rem)] leading-[1.05] tracking-tight">
								{featured.name}
							</span>
							{featured.date ? (
								<span className="text-white/85">
									{featured.event
										? describeTiming(featured.event, timezone)
										: formatInCampusTz(
												featured.date,
												timezone,
												featured.allDay ? "date" : "datetime",
											).replace(/, \d{4}/, "")}
								</span>
							) : null}
							<span className="mt-3 inline-flex h-12 w-fit items-center rounded-full bg-white px-6 font-bold font-heading text-hc-deep shadow-lg">
								{featured.registrationId
									? featured.mineCount > 0
										? "You're in · See details"
										: "Sign up"
									: "See details"}
							</span>
						</span>
					</span>
				</Link>
			) : (
				<h1 className="font-extrabold font-heading text-4xl tracking-tight">
					Events
				</h1>
			)}

			{/* 2 — You're going */}
			{going.length > 0 ? (
				<Section title="You're going">
					<ul className="mt-5 grid gap-3 md:grid-cols-2">
						{going.map((r, i) => {
							const md = monthDay(r.startsAt, timezone);
							return (
								<li key={r.id}>
									<Link
										href={`/my/signups/${r.id}`}
										className="flex min-h-24 overflow-hidden rounded-2xl bg-white text-hc-deep shadow-lg transition hover:-translate-y-0.5"
									>
										<span
											className={`flex w-20 shrink-0 flex-col items-center justify-center border-hc-deep/30 border-r-2 border-dashed ${i % 2 === 0 ? "bg-hc-coral" : "bg-hc-sun"}`}
										>
											{md ? (
												<>
													<span className="font-bold font-heading text-[11px] tracking-[0.14em]">
														{md.month}
													</span>
													<span className="font-extrabold font-heading text-3xl leading-none">
														{md.day}
													</span>
												</>
											) : (
												<Ticket className="size-7" aria-hidden="true" />
											)}
										</span>
										<span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-4 py-3">
											<span className="line-clamp-2 font-extrabold font-heading text-lg leading-tight">
												{r.eventName}
											</span>
											<span className="text-[#4b5d62] text-sm">
												{[
													when(r, timezone),
													r.mineCount === 1
														? "You're in"
														: `${r.mineCount} of you are in`,
												]
													.filter(Boolean)
													.join(" · ")}
											</span>
										</span>
									</Link>
								</li>
							);
						})}
					</ul>
				</Section>
			) : null}

			{/* 3 — Sign up now */}
			{open.length > 0 ? (
				<section id="sign-up" className="scroll-mt-24">
					<Section title="Sign up now">
						<ul className="hc-scroll-row -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-2 md:gap-4 md:overflow-visible md:px-0 lg:grid-cols-3">
							{open.map((r) => {
								const img = pic(r.imageKey);
								const filled =
									r.capacity && r.capacity > 0
										? Math.min(
												100,
												Math.round((r.confirmed / r.capacity) * 100),
											)
										: null;
								return (
									<li
										key={r.id}
										className="w-[80%] max-w-sm shrink-0 snap-start md:w-auto md:max-w-none"
									>
										<Link
											href={`/my/signups/${r.id}`}
											className="hc-card flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg"
										>
											<span
												className="relative block aspect-[16/8] overflow-hidden"
												style={{
													background: `linear-gradient(135deg, ${r.color}, #0b2e36)`,
												}}
											>
												{img ? (
													// biome-ignore lint/performance/noImgElement: signed storage link
													<img
														src={img}
														alt=""
														className="absolute inset-0 size-full object-cover"
													/>
												) : (
													<span
														aria-hidden="true"
														className="absolute -right-10 -bottom-16 size-48 rounded-full bg-[radial-gradient(circle,rgba(245,184,65,.55),transparent_65%)]"
													/>
												)}
											</span>
											<span className="flex flex-1 flex-col gap-1 p-4">
												<span className="line-clamp-2 font-extrabold font-heading text-lg leading-tight">
													{r.eventName}
												</span>
												{r.startsAt ? (
													<span className="text-muted-foreground text-sm">
														{formatInCampusTz(
															r.startsAt,
															timezone,
															r.allDay ? "date" : "datetime",
														).replace(/, \d{4}/, "")}
													</span>
												) : null}
												{filled !== null ? (
													<>
														<span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
															<span
																className="block h-full rounded-full bg-hc-coral"
																style={{ width: `${Math.max(4, filled)}%` }}
															/>
														</span>
														<span className="text-muted-foreground text-xs">
															{r.spotsLeft === 0
																? "Full · join the waitlist"
																: `${r.spotsLeft} ${r.spotsLeft === 1 ? "spot" : "spots"} left`}
														</span>
													</>
												) : (
													<span className="mt-auto pt-2 font-bold font-heading text-hc-accent text-sm">
														Open for sign-up
													</span>
												)}
											</span>
										</Link>
									</li>
								);
							})}
						</ul>
					</Section>
				</section>
			) : null}

			{/* 4 — Church calendar */}
			<section id="calendar" className="scroll-mt-24">
				<MonthCalendar
					title={monthTitle(shown.year, shown.month)}
					weeks={weeks}
					today={today}
					prevHref={isThisMonth ? null : monthHref(prev.year, prev.month)}
					nextHref={monthHref(next.year, next.month)}
					todayHref="/my/events#calendar"
					showToday={!isThisMonth}
					feed={feed}
					empty={calEvents.length === 0}
				/>
			</section>
		</main>
	);
}
