// Congregation app — Events (docs/07 § 87), three parts:
// 1. "You're going": your family's sign-ups as tickets on a Deep Water →
//    Teal band.
// 2. "Sign up now": open registrations as big swipeable poster cards with a
//    spots-left bar.
// 3. "Church calendar": Week strip or Month grid; tap a day for its events;
//    "Add to my calendar" subscribes the phone.

import { ArrowRight, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { siteOrigin } from "@/lib/site-origin";
import { signedImageUrls } from "@/lib/storage/image-url";
import { addDays, dayOf } from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import {
	type CalItem,
	ChurchCalendar,
} from "@/modules/congregation/components/church-calendar";
import { Section } from "@/modules/congregation/components/ui";
import { groupByDay, monthsBetween } from "@/modules/congregation/event-days";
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

export default async function MyEventsPage() {
	const user = await getCurrentUser();
	const now = new Date();
	const [events, registrations, { timezone }, origin] = await Promise.all([
		listPublicEvents(now, new Date(now.getTime() + RANGE_DAYS * DAY), {
			take: 500,
		}),
		listRegistrations(user, now),
		getChurchPlace(),
		siteOrigin(),
	]);
	const going = registrations.filter((r) => r.mineCount > 0);
	const open = registrations.filter(
		(r) => r.mineCount === 0 && r.window.open && !r.archivedAt,
	);
	const pictures = await signedImageUrls([
		...events.map((e) => e.imageKey),
		...open.map((r) => r.imageKey),
	]);
	const pic = (key: string | null) =>
		key ? (pictures.get(key) ?? null) : null;
	const feed = `${origin.replace(/^https?:/, "webcal:")}/feeds/church.ics`;

	const today = dayOf(now, timezone);
	const last = addDays(today, RANGE_DAYS - 1);
	const grouped = groupByDay(events, timezone, today, last);
	const days: Record<string, CalItem[]> = {};
	for (const [d, list] of Object.entries(grouped)) {
		days[d] = list.map((e) => ({
			key: e.id,
			href: e.registrationId
				? `/my/signups/${e.registrationId}`
				: `/my/events/${e.id}`,
			name: e.name,
			meta: `${describeTiming(e, timezone)}${e.location ? ` · ${e.location}` : ""}`,
			color: e.color,
			imageUrl: pic(e.imageKey),
			startsAt: e.startsAt,
			signup: Boolean(e.registrationId),
		}));
	}

	return (
		<main className="flex flex-col gap-8">
			{/* 1 — You're going */}
			<section className="relative -mx-4 overflow-hidden bg-gradient-to-br from-hc-deep via-[#0b5566] to-hc-teal px-4 pt-6 pb-7 text-white sm:-mx-6 sm:px-6 md:mx-0 md:rounded-[2rem] md:px-8 md:pt-8 md:pb-9">
				<span
					aria-hidden="true"
					className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full bg-[radial-gradient(circle,rgba(242,107,79,.55),transparent_65%)]"
				/>
				<span
					aria-hidden="true"
					className="pointer-events-none absolute -bottom-28 -left-16 size-64 rounded-full bg-[radial-gradient(circle,rgba(245,184,65,.3),transparent_65%)]"
				/>
				<div className="relative">
					<h1 className="font-extrabold font-heading text-[clamp(2rem,7vw,3rem)] leading-none tracking-tight">
						{going.length > 0 ? "You're going" : "Events"}
					</h1>
					<p className="mt-1.5 text-white/80">
						{going.length > 0
							? `${going.length} ${going.length === 1 ? "event" : "events"} · tap a ticket for details`
							: "You haven't signed up for anything yet."}
					</p>
					{going.length > 0 ? (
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
					) : open.length > 0 ? (
						<a
							href="#sign-up"
							className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-bold font-heading text-hc-deep shadow-lg"
						>
							Find something to sign up for
							<ArrowRight className="size-4" aria-hidden="true" />
						</a>
					) : null}
				</div>
			</section>

			{/* 2 — Sign up now */}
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

			{/* 3 — Church calendar */}
			<Section title="Church calendar">
				<ChurchCalendar
					today={today}
					last={last}
					days={days}
					months={monthsBetween(today, last)}
					timezone={timezone}
					feed={feed}
				/>
			</Section>
		</main>
	);
}
