// Congregation app — Events: open sign-ups, then the next three months of
// events on public calendars, with a calendar subscribe link.

import { CalendarPlus, ChevronRight, Ticket, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { siteOrigin } from "@/lib/site-origin";
import { dayOf, dayTitle } from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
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
		<main className="flex flex-col gap-6">
			{registrations.length > 0 ? (
				<section className="flex flex-col gap-2">
					<h2 className="flex items-center gap-2 font-bold font-heading text-lg">
						<Ticket className="size-5 text-hc-coral" aria-hidden="true" />
						Sign-ups
					</h2>
					<ul className="grid gap-2 sm:grid-cols-2">
						{registrations.map((r) => (
							<li key={r.id}>
								<Link
									href={`/my/signups/${r.id}`}
									className="flex h-full items-stretch overflow-hidden rounded-2xl border border-border bg-card transition hover:border-hc-coral/60 hover:shadow-md"
								>
									<span
										aria-hidden="true"
										className="w-2 shrink-0"
										style={{ background: r.color }}
									/>
									<span className="flex min-w-0 flex-1 flex-col px-3 py-2.5">
										<span className="truncate font-bold font-heading">
											{r.eventName}
										</span>
										<span className="text-muted-foreground text-sm">
											{formatInCampusTz(r.startsAt, timezone, "long").replace(
												/ at .*/,
												"",
											)}
										</span>
									</span>
									<span
										className={`m-2 self-center rounded-full px-2.5 py-0.5 font-semibold text-xs ${r.mineCount > 0 ? "bg-hc-teal/15 text-hc-teal-dark dark:text-hc-teal" : "bg-hc-coral/25"}`}
									>
										{r.mineCount > 0
											? "You're in"
											: r.spotsLeft === 0
												? "Full"
												: "Sign up"}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</section>
			) : null}

			<section className="flex flex-col gap-4">
				<h2 className="font-bold font-heading text-lg">Church calendar</h2>
				{events.length === 0 ? (
					<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground">
						Nothing posted yet — check back soon.
					</p>
				) : (
					<ol className="flex flex-col gap-5">
						{[...byDay].map(([d, list]) => (
							<li key={d} className="flex flex-col gap-2">
								<h3 className="font-bold font-heading text-muted-foreground text-sm uppercase tracking-wider">
									{dayTitle(d)}
								</h3>
								<ul className="flex flex-col gap-2">
									{list.map((e) => (
										<li key={e.id}>
											<Link
												href={`/my/events/${e.id}`}
												className="flex items-stretch overflow-hidden rounded-2xl border border-border bg-card transition hover:border-hc-teal/60 hover:shadow-md"
											>
												<span
													aria-hidden="true"
													className="w-2 shrink-0"
													style={{ background: e.color }}
												/>
												<span className="flex min-w-0 flex-1 flex-col px-3 py-2.5">
													<span className="truncate font-bold font-heading">
														{e.name}
													</span>
													<span className="text-muted-foreground text-sm">
														{describeTiming(e, timezone)}
														{e.location ? ` · ${e.location}` : ""}
													</span>
												</span>
												{e.registrationId ? (
													<span className="m-2 flex items-center gap-1 self-center rounded-full bg-hc-coral/25 px-2.5 py-0.5 font-semibold text-xs">
														<Ticket className="size-3.5" aria-hidden="true" />
														Sign-ups
													</span>
												) : null}
											</Link>
										</li>
									))}
								</ul>
							</li>
						))}
					</ol>
				)}
			</section>

			<Link
				href="/my/groups"
				className="flex items-center gap-3 rounded-3xl border border-border bg-card p-4 transition hover:border-hc-plum/60"
			>
				<span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-hc-plum text-white">
					<Users className="size-5" aria-hidden="true" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block font-bold font-heading">Groups</span>
					<span className="text-muted-foreground text-sm">
						Find a group to grow with — coming soon
					</span>
				</span>
				<ChevronRight
					className="size-4 text-muted-foreground"
					aria-hidden="true"
				/>
			</Link>

			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4 text-sm">
				<h2 className="flex items-center gap-2 font-bold font-heading text-base">
					<CalendarPlus className="size-5 text-hc-teal" aria-hidden="true" />
					Put these on your phone&rsquo;s calendar
				</h2>
				<p className="text-muted-foreground">
					Subscribe once and new events show up on their own.
				</p>
				<a
					href={feed}
					className="w-fit rounded-full bg-hc-teal px-4 py-2 font-semibold text-hc-deep hover:bg-hc-teal/90"
				>
					Subscribe
				</a>
			</section>
		</main>
	);
}
