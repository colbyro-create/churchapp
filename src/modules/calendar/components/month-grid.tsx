// Month view (docs/07 § 27, restyled § 98): a clean card, today in coral.
// Tap a day to pick it (its events list below the month); long events are
// thin bars; phones show coloured dots instead of cut-off names.

import { Ticket } from "lucide-react";
import Link from "next/link";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { inkOn, PENDING_STRIPES } from "../colors";
import { daysCovered, monthGrid, type Ymd } from "../grid";
import { hiddenPerDay, layoutWeek } from "../layout";
import { calendarHref } from "../nav";
import type { CalendarEvent } from "../queries";

const LANES = 3;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function eventHref(e: Pick<CalendarEvent, "id" | "servicePlanId">) {
	return e.servicePlanId
		? `/services/${e.servicePlanId}`
		: `/calendar/events/${e.id}`;
}

function shortTime(d: Date, tz: string) {
	// "9:00 AM" → "9a", "6:30 PM" → "6:30p"
	return formatInCampusTz(d, tz, "time")
		.replace(":00", "")
		.replace(" AM", "a")
		.replace(" PM", "p");
}

export function MonthGrid(p: {
	year: number;
	month: number;
	today: Ymd;
	tz: string;
	events: CalendarEvent[];
	cal?: string;
	/** The picked day (its events show under the month). */
	selected?: Ymd | null;
}) {
	const weeks = monthGrid(p.year, p.month);
	const inMonth = (d: Ymd) => Number(d.slice(5, 7)) === p.month;
	const pick = (d: Ymd) => `${calendarHref({ date: d, cal: p.cal })}#day`;
	// Phone dots: up to 4 colours per day.
	const dots = new Map<Ymd, CalendarEvent[]>();
	for (const e of p.events) {
		for (const d of daysCovered(e, p.tz)) {
			dots.set(d, [...(dots.get(d) ?? []), e]);
		}
	}
	return (
		<div className="overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-sm">
			<div className="grid grid-cols-7 border-border border-b">
				{DAYS.map((d) => (
					<div
						key={d}
						className="py-2.5 text-center font-semibold text-muted-foreground text-xs sm:text-sm"
					>
						<span className="sm:hidden">{d.slice(0, 1)}</span>
						<span className="max-sm:hidden">{d}</span>
					</div>
				))}
			</div>
			{weeks.map((week) => {
				const { segments } = layoutWeek(week, p.events, p.tz);
				const hidden = hiddenPerDay(segments, LANES);
				return (
					<div
						key={week[0]}
						className="relative grid grid-cols-7 border-border border-t first:border-t-0 max-sm:grid-rows-[4.25rem]!"
						style={{
							gridTemplateRows: `2.25rem repeat(${LANES}, 1.375rem) 1.25rem`,
						}}
					>
						{week.map((d, i) => {
							const list = dots.get(d) ?? [];
							// The whole day box is the tap target (number, dots and
							// empty space); event bars sit on top and open the event.
							return (
								<Link
									key={`bg-${d}`}
									href={pick(d)}
									aria-label={`${d}${list.length ? `, ${list.length} event${list.length === 1 ? "" : "s"}` : ""}`}
									aria-current={d === p.selected ? "date" : undefined}
									className={`block transition-colors hover:bg-muted/60 active:bg-hc-teal/15 ${i ? "border-border border-l" : ""} ${inMonth(d) ? "" : "bg-muted/50"} ${d === p.selected ? "bg-hc-teal/10 ring-2 ring-hc-teal ring-inset" : ""}`}
									style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
								/>
							);
						})}
						{week.map((d, i) => {
							const isToday = d === p.today;
							const list = dots.get(d) ?? [];
							return (
								<div
									key={`n-${d}`}
									aria-hidden="true"
									className="pointer-events-none z-10 flex flex-col items-center gap-1 px-1.5 pt-1.5 sm:items-start sm:px-2"
									style={{ gridColumn: i + 1, gridRow: 1 }}
								>
									<span
										className={`flex size-7 items-center justify-center rounded-full font-bold font-heading text-sm tabular-nums sm:text-base ${
											isToday
												? "bg-hc-teal-dark text-white"
												: inMonth(d)
													? ""
													: "text-muted-foreground/60"
										}`}
									>
										{Number(d.slice(8))}
									</span>
									{list.length ? (
										<span
											aria-hidden="true"
											className="flex flex-wrap justify-center gap-0.5 sm:hidden"
										>
											{list.slice(0, 4).map((e) => (
												<span
													key={e.id}
													className={`size-1.5 rounded-full ${e.pending ? "border bg-transparent!" : ""}`}
													style={{ background: e.color, borderColor: e.color }}
												/>
											))}
										</span>
									) : null}
								</div>
							);
						})}
						{segments
							.filter((s) => s.lane < LANES)
							.map((s) => {
								const e = s.event;
								const style = {
									gridColumn: `${s.col + 1} / span ${s.span}`,
									gridRow: s.lane + 2,
								};
								if (s.filled) {
									return (
										<Link
											key={`${e.id}-${week[0]}`}
											href={eventHref(e)}
											style={{
												...style,
												background: e.color,
												backgroundImage: e.pending
													? PENDING_STRIPES
													: undefined,
												color: inkOn(e.color),
											}}
											className={`z-10 mx-0.5 my-0.5 flex items-center truncate px-2 font-semibold text-[11px] leading-none hover:brightness-105 max-sm:hidden sm:text-xs ${s.fromBefore ? "-ml-px rounded-l-none" : "rounded-l-md"} ${s.intoAfter ? "-mr-px rounded-r-none" : "rounded-r-md"}`}
											title={
												e.pending ? `${e.name} (pending approval)` : e.name
											}
										>
											<span className="truncate">{e.name}</span>
											{e.signups ? (
												<Ticket
													className="ml-1 size-3 shrink-0"
													aria-label="Takes sign-ups"
												/>
											) : null}
										</Link>
									);
								}
								return (
									<Link
										key={`${e.id}-${week[0]}`}
										href={eventHref(e)}
										style={style}
										className="z-10 mx-0.5 my-px flex min-w-0 items-center gap-1 rounded-md px-1 text-xs hover:bg-muted max-sm:hidden"
										title={e.pending ? `${e.name} (pending approval)` : e.name}
									>
										<span
											aria-hidden="true"
											className={`size-2 shrink-0 rounded-full ${e.pending ? "border-2 bg-transparent!" : ""}`}
											style={{ background: e.color, borderColor: e.color }}
										/>
										<span className="shrink-0 text-muted-foreground tabular-nums">
											{shortTime(e.startsAt, p.tz)}
										</span>
										<span
											className={`truncate font-semibold ${e.pending ? "italic opacity-80" : ""}`}
										>
											{e.name}
										</span>
										{e.signups ? (
											<Ticket
												className="size-3 shrink-0 text-muted-foreground"
												aria-label="Takes sign-ups"
											/>
										) : null}
									</Link>
								);
							})}
						{hidden.map((n, i) =>
							n > 0 ? (
								<Link
									key={`more-${week[i]}`}
									href={pick(week[i])}
									className="z-10 truncate px-2 font-semibold text-hc-accent text-xs hover:underline max-sm:hidden"
									style={{ gridColumn: i + 1, gridRow: LANES + 2 }}
								>
									+{n} more
								</Link>
							) : null,
						)}
					</div>
				);
			})}
		</div>
	);
}
