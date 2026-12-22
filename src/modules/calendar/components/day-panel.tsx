// Under the month (docs/07 § 98): the picked day's events with times,
// places, sign-ups and approval state, plus "Add on this day".

import { CalendarDays, Plus, Ticket } from "lucide-react";
import Link from "next/link";
import { PENDING_STRIPES } from "../colors";
import { daysCovered, dayTitle, type Ymd } from "../grid";
import { calendarHref } from "../nav";
import type { CalendarEvent } from "../queries";
import { describeTiming } from "../timing";
import { eventHref } from "./month-grid";

export function DayPanel(p: {
	day: Ymd;
	today: Ymd;
	tz: string;
	events: CalendarEvent[];
	cal?: string;
	canCreate: boolean;
}) {
	const list = p.events.filter((e) => daysCovered(e, p.tz).includes(p.day));
	return (
		<section
			id="day"
			aria-labelledby="day-title"
			className="flex scroll-mt-24 flex-col gap-3 rounded-3xl border border-border bg-card p-4 sm:p-5"
		>
			<div className="flex flex-wrap items-center gap-2">
				<h2
					id="day-title"
					className="mr-auto font-bold font-heading text-xl tracking-tight"
				>
					{dayTitle(p.day)}
					{p.day === p.today ? (
						<span className="ml-2 rounded-full bg-hc-teal-dark px-2 py-0.5 align-middle font-bold text-white text-xs">
							Today
						</span>
					) : null}
				</h2>
				<Link
					href={calendarHref({ view: "day", date: p.day, cal: p.cal })}
					className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border px-4 font-medium hover:bg-muted"
				>
					<CalendarDays className="size-4" aria-hidden="true" />
					Day view
				</Link>
				{p.canCreate ? (
					<Link
						href={`/calendar/new?date=${p.day}`}
						className="inline-flex h-11 items-center gap-1.5 rounded-full bg-foreground px-4 font-semibold text-background hover:opacity-90"
					>
						<Plus className="size-4" aria-hidden="true" />
						Add on this day
					</Link>
				) : null}
			</div>
			{list.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground">
					Nothing on this day.
				</p>
			) : (
				<ul className="flex flex-col gap-2">
					{list.map((e) => (
						<li key={e.id}>
							<Link
								href={eventHref(e)}
								className="flex items-stretch overflow-hidden rounded-2xl border border-border transition hover:bg-muted"
							>
								<span
									aria-hidden="true"
									className="w-1.5 shrink-0"
									style={{
										background: e.color,
										backgroundImage: e.pending ? PENDING_STRIPES : undefined,
									}}
								/>
								<span className="flex min-w-0 flex-1 flex-col px-3 py-2.5">
									<span className="truncate font-semibold">{e.name}</span>
									<span className="text-muted-foreground text-sm">
										{describeTiming(e, p.tz)}
										{e.location ? ` · ${e.location}` : ""}
										{` · ${e.calendarName}`}
									</span>
								</span>
								{e.signups ? (
									<span className="m-2 flex items-center gap-1 self-center rounded-full bg-hc-teal/15 px-2.5 py-0.5 font-semibold text-xs">
										<Ticket className="size-3.5" aria-hidden="true" />
										<span className="max-sm:sr-only">Sign-ups</span>
									</span>
								) : null}
								{e.pending ? (
									<span className="m-2 self-center rounded-full bg-hc-sun px-2.5 py-0.5 font-semibold text-hc-deep text-xs">
										Pending
									</span>
								) : null}
							</Link>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
