// Congregation app — Events: open sign-ups, then the next three months of
// events on public calendars, with a calendar subscribe link.

import { CalendarPlus, ChevronRight, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { siteOrigin } from "@/lib/site-origin";
import { dayOf, dayTitle } from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import {
	Badge,
	DateBlock,
	Section,
} from "@/modules/congregation/components/ui";
import { listRegistrations } from "@/modules/registrations/queries";
import { listPublicEvents, type PublicEvent } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Events" };

const DAY = 24 * 3600 * 1000;

export default async function MyEventsPage() {
	const user = await getCurrentUser();
	const now = new Date();
	const [events, registrations, { timezone }, origin] = await Promise.all([
		listPublicEvents(now, new Date(now.getTime() + 90 * DAY), { take: 300 }),
		listRegistrations(user, now),
		getChurchPlace(),
		siteOrigin(),
	]);
	const byDay = new Map<string, PublicEvent[]>();
	for (const e of events) {
		const d = dayOf(e.startsAt < now ? now : e.startsAt, timezone);
		byDay.set(d, [...(byDay.get(d) ?? []), e]);
	}
	const feed = `${origin.replace(/^https?:/, "webcal:")}/feeds/church.ics`;

	return (
		<main className="flex flex-col gap-7">
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Events
				</h1>
				<p className="text-muted-foreground text-sm">
					What&rsquo;s happening at Heart City.
				</p>
			</header>

			{registrations.length > 0 ? (
				<Section title="Sign up">
					<ul className="hc-scroll-row -mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
						{registrations.map((r) => (
							<li key={r.id} className="w-64 shrink-0">
								<Link
									href={`/my/signups/${r.id}`}
									className="hc-card flex h-full flex-col overflow-hidden transition hover:shadow-lg"
								>
									<span
										aria-hidden="true"
										className="h-1.5"
										style={{ background: r.color }}
									/>
									<span className="flex flex-1 gap-3 p-3">
										<DateBlock
											date={r.startsAt}
											timezone={timezone}
											color={r.color}
										/>
										<span className="flex min-w-0 flex-1 flex-col gap-1.5">
											<span className="line-clamp-2 font-bold font-heading text-sm leading-snug">
												{r.eventName}
											</span>
											<span>
												{r.mineCount > 0 ? (
													<Badge tone="teal">You&rsquo;re in</Badge>
												) : r.spotsLeft === 0 ? (
													<Badge tone="muted">Full</Badge>
												) : (
													<Badge tone="coral">Sign up</Badge>
												)}
											</span>
										</span>
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			) : null}

			<Link
				href="/my/groups"
				className="hc-card flex items-center gap-3 p-4 transition hover:shadow-lg"
			>
				<span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-hc-deep text-white">
					<Users className="size-5" aria-hidden="true" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block font-extrabold font-heading">Groups</span>
					<span className="text-muted-foreground text-sm">
						Find a group to grow with — coming soon
					</span>
				</span>
				<ChevronRight
					className="size-5 text-muted-foreground"
					aria-hidden="true"
				/>
			</Link>

			<Section title="Church calendar">
				{events.length === 0 ? (
					<p className="hc-card p-8 text-center text-muted-foreground">
						Nothing posted yet — check back soon.
					</p>
				) : (
					<ol className="flex flex-col gap-5">
						{[...byDay].map(([d, list]) => (
							<li key={d} className="flex flex-col gap-2">
								<h3 className="font-bold font-heading text-muted-foreground text-xs uppercase tracking-widest">
									{dayTitle(d)}
								</h3>
								<ul className="flex flex-col gap-2">
									{list.map((e) => (
										<li key={e.id}>
											<Link
												href={`/my/events/${e.id}`}
												className="hc-card flex items-center gap-3 p-3 transition hover:shadow-lg"
											>
												<DateBlock
													date={e.startsAt < now ? now : e.startsAt}
													timezone={timezone}
													color={e.color}
												/>
												<span className="flex min-w-0 flex-1 flex-col">
													<span className="truncate font-bold font-heading">
														{e.name}
													</span>
													<span className="truncate text-muted-foreground text-sm">
														{describeTiming(e, timezone)}
														{e.location ? ` · ${e.location}` : ""}
													</span>
												</span>
												{e.registrationId ? (
													<Badge tone="coral">Sign-ups</Badge>
												) : (
													<ChevronRight
														className="size-4 shrink-0 text-muted-foreground"
														aria-hidden="true"
													/>
												)}
											</Link>
										</li>
									))}
								</ul>
							</li>
						))}
					</ol>
				)}
			</Section>

			<section className="hc-card flex flex-col gap-2 p-5 text-sm">
				<h2 className="flex items-center gap-2 font-extrabold font-heading text-base">
					<CalendarPlus
						className="size-5 text-hc-teal-dark"
						aria-hidden="true"
					/>
					Put these on your phone&rsquo;s calendar
				</h2>
				<p className="text-muted-foreground">
					Subscribe once and new events show up on their own.
				</p>
				<a
					href={feed}
					className="mt-1 inline-flex h-10 w-fit items-center rounded-xl bg-hc-deep px-4 font-bold font-heading text-white hover:bg-hc-deep/90"
				>
					Subscribe
				</a>
			</section>
		</main>
	);
}
