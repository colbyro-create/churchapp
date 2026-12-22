// List view: each day of the month that has something on it.

import { Ticket } from "lucide-react";
import Link from "next/link";
import { inkOn, PENDING_STRIPES } from "../colors";
import { daysCovered, dayTitle, type Ymd } from "../grid";
import type { CalendarEvent } from "../queries";
import { describeTiming } from "../timing";
import { eventHref } from "./month-grid";

export function Agenda(p: {
	year: number;
	month: number;
	today: Ymd;
	tz: string;
	events: CalendarEvent[];
}) {
	const prefix = `${p.year}-${String(p.month).padStart(2, "0")}`;
	const byDay = new Map<Ymd, CalendarEvent[]>();
	for (const e of p.events) {
		// A multi-day event shows once: on its first day in this month.
		const d = daysCovered(e, p.tz).find((x) => x.startsWith(prefix));
		if (d) byDay.set(d, [...(byDay.get(d) ?? []), e]);
	}
	const days = [...byDay.keys()].sort();
	if (days.length === 0) {
		return (
			<p className="rounded-3xl border border-dashed p-10 text-center text-muted-foreground text-sm">
				Nothing on the calendar this month.
			</p>
		);
	}
	return (
		<ol className="flex flex-col gap-3">
			{days.map((d) => {
				const [weekday, rest] = dayTitle(d).split(", ");
				const isToday = d === p.today;
				return (
					<li
						key={d}
						id={`d-${d}`}
						className="flex scroll-mt-24 gap-3 rounded-3xl border border-border bg-card p-3 text-card-foreground shadow-sm sm:gap-4 sm:p-4"
					>
						<div className="flex w-14 shrink-0 flex-col items-center pt-0.5 sm:w-16">
							<span className="font-bold font-heading text-[11px] text-muted-foreground uppercase tracking-widest">
								{weekday.slice(0, 3)}
							</span>
							<span
								className={`mt-0.5 flex size-10 items-center justify-center rounded-full font-extrabold font-heading text-xl ${isToday ? "bg-hc-teal-dark text-white" : ""}`}
							>
								{Number(d.slice(8))}
							</span>
							<span className="sr-only">{rest}</span>
						</div>
						<ul className="flex min-w-0 flex-1 flex-col gap-2">
							{(byDay.get(d) ?? []).map((e) => (
								<li key={e.id}>
									<Link
										href={eventHref(e)}
										className="flex items-stretch overflow-hidden rounded-2xl bg-muted/60 transition hover:bg-muted"
									>
										<span
											aria-hidden="true"
											className="w-2 shrink-0"
											style={{
												background: e.color,
												backgroundImage: e.pending
													? PENDING_STRIPES
													: undefined,
											}}
										/>
										<span className="flex min-w-0 flex-1 flex-col px-3 py-2">
											<span className="truncate font-bold font-heading">
												{e.name}
											</span>
											<span className="text-muted-foreground text-sm">
												{describeTiming(e, p.tz)}
												{e.location ? ` · ${e.location}` : ""}
											</span>
										</span>
										{e.signups ? (
											<span className="m-2 flex items-center gap-1 self-center rounded-full bg-hc-teal/15 px-2.5 py-0.5 font-semibold text-foreground text-xs">
												<Ticket className="size-3.5" aria-hidden="true" />
												Sign-ups
											</span>
										) : null}
										{e.pending ? (
											<span className="m-2 self-center rounded-full bg-hc-sun px-2.5 py-0.5 font-semibold text-hc-deep text-xs">
												Pending
											</span>
										) : null}
										<span
											className="m-2 hidden self-center rounded-full px-2.5 py-0.5 font-semibold text-xs sm:inline"
											style={{ background: e.color, color: inkOn(e.color) }}
										>
											{e.calendarName}
										</span>
									</Link>
								</li>
							))}
						</ul>
					</li>
				);
			})}
		</ol>
	);
}
