import { CalendarPlus, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { siteOrigin } from "@/lib/site-origin";
import { dayOf, dayTitle } from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import {
	listPublicCalendars,
	listPublicEvents,
	type PublicEvent,
} from "@/modules/sharing/public";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Events",
	description: "What's coming up at Heart City Church in Angleton, TX.",
};

const DAY = 24 * 3600 * 1000;

export default async function PublicEventsPage({
	searchParams,
}: {
	searchParams: Promise<{ cal?: string }>;
}) {
	const { cal } = await searchParams;
	const calendars = await listPublicCalendars();
	const chosen = calendars.find((c) => c.id === cal);
	const now = new Date();
	const events = await listPublicEvents(
		now,
		new Date(now.getTime() + 90 * DAY),
		{
			calendarId: chosen?.id,
			take: 300,
		},
	);
	const { timezone } = await getChurchPlace();
	const origin = await siteOrigin();
	const byDay = new Map<string, PublicEvent[]>();
	for (const e of events) {
		// Multi-day events show on their first day still to come.
		const d = dayOf(e.startsAt < now ? now : e.startsAt, timezone);
		byDay.set(d, [...(byDay.get(d) ?? []), e]);
	}
	const feed = `${origin.replace(/^https?:/, "webcal:")}/feeds/${chosen?.id ?? "church"}.ics`;

	return (
		<main className="flex flex-col gap-5">
			<header className="flex flex-col gap-1">
				<h1 className="font-extrabold font-heading text-3xl">
					{chosen ? chosen.name : "Upcoming events"}
				</h1>
				<p className="text-muted-foreground text-sm">
					The next three months at Heart City Church.
				</p>
			</header>

			{calendars.length > 1 ? (
				<nav aria-label="Calendars" className="flex flex-wrap gap-2">
					<Chip href="/events" active={!chosen} label="All" />
					{calendars.map((c) => (
						<Chip
							key={c.id}
							href={`/events?cal=${c.id}`}
							active={chosen?.id === c.id}
							label={c.name}
							color={c.color}
						/>
					))}
				</nav>
			) : null}

			{events.length === 0 ? (
				<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground">
					Nothing posted yet — check back soon.
				</p>
			) : (
				<ol className="flex flex-col gap-5">
					{[...byDay].map(([d, list]) => (
						<li key={d} className="flex flex-col gap-2">
							<h2 className="font-bold font-heading text-sm uppercase tracking-wider text-muted-foreground">
								{dayTitle(d)}
							</h2>
							<ul className="flex flex-col gap-2">
								{list.map((e) => (
									<li key={e.id}>
										<Link
											href={`/events/${e.id}`}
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

			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4 text-sm">
				<h2 className="flex items-center gap-2 font-bold font-heading text-base">
					<CalendarPlus className="size-5 text-hc-teal" aria-hidden="true" />
					Put these on your phone's calendar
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

function Chip(p: {
	href: string;
	active: boolean;
	label: string;
	color?: string;
}) {
	return (
		<Link
			href={p.href}
			aria-current={p.active ? "page" : undefined}
			className={`flex items-center gap-2 rounded-full border px-3 py-1.5 font-medium text-sm ${p.active ? "border-transparent bg-foreground text-background" : "border-border hover:bg-muted"}`}
		>
			{p.color ? (
				<span
					aria-hidden="true"
					className="size-2.5 rounded-full"
					style={{ background: p.color }}
				/>
			) : null}
			{p.label}
		</Link>
	);
}
