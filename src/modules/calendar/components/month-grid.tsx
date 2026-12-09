// Month view (docs/07 § 27): Google-Calendar-style bars on a sand card
// that matches the church's printed calendars.

import { Ticket } from "lucide-react";
import Link from "next/link";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { inkOn, PENDING_STRIPES } from "../colors";
import { monthGrid, type Ymd } from "../grid";
import { hiddenPerDay, layoutWeek } from "../layout";
import type { CalendarEvent } from "../queries";
import { calendarHref } from "./toolbar";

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
}) {
	const weeks = monthGrid(p.year, p.month);
	const inMonth = (d: Ymd) => Number(d.slice(5, 7)) === p.month;
	return (
		<div className="overflow-hidden rounded-3xl bg-hc-sand text-hc-deep shadow-lg ring-1 ring-black/5">
			<div className="grid grid-cols-7 border-hc-deep/10 border-b">
				{DAYS.map((d) => (
					<div
						key={d}
						className="py-2.5 text-center font-extrabold font-heading text-[11px] text-hc-teal-dark uppercase tracking-[0.2em] sm:text-xs"
					>
						{d}
					</div>
				))}
			</div>
			{weeks.map((week) => {
				const { segments } = layoutWeek(week, p.events, p.tz);
				const hidden = hiddenPerDay(segments, LANES);
				return (
					<div
						key={week[0]}
						className="relative grid grid-cols-7 border-hc-deep/10 border-t first:border-t-0"
						style={{
							gridTemplateRows: `2.25rem repeat(${LANES}, 1.375rem) 1.25rem`,
						}}
					>
						{week.map((d, i) => (
							<div
								key={`bg-${d}`}
								aria-hidden="true"
								className={`${i ? "border-hc-deep/10 border-l" : ""} ${i === 0 ? "bg-hc-deep/[0.05]" : ""} ${inMonth(d) ? "" : "bg-hc-deep/[0.04]"}`}
								style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
							/>
						))}
						{week.map((d, i) => {
							const isToday = d === p.today;
							return (
								<Link
									key={`n-${d}`}
									href={calendarHref({ view: "day", date: d, cal: p.cal })}
									className="z-10 flex items-start px-1.5 pt-1.5 sm:px-2"
									style={{ gridColumn: i + 1, gridRow: 1 }}
									aria-label={d}
								>
									<span
										className={`flex size-7 items-center justify-center rounded-full font-extrabold font-heading text-sm sm:text-base ${
											isToday
												? "bg-hc-coral text-hc-deep"
												: i === 0 && inMonth(d)
													? "bg-hc-teal text-hc-deep"
													: inMonth(d)
														? ""
														: "text-hc-deep/35"
										}`}
									>
										{Number(d.slice(8))}
									</span>
								</Link>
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
											className={`z-10 mx-0.5 my-px flex items-center truncate px-2 font-bold font-heading text-[10px] uppercase tracking-wide hover:brightness-105 sm:text-[11px] ${s.fromBefore ? "-ml-px rounded-l-none" : "rounded-l-full"} ${s.intoAfter ? "-mr-px rounded-r-none" : "rounded-r-full"}`}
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
										style={{
											...style,
											background: `color-mix(in srgb, ${e.color} 22%, transparent)`,
										}}
										className="z-10 mx-0.5 my-px flex min-w-0 items-center gap-1 rounded-md px-1 text-[10px] hover:brightness-95 sm:bg-transparent! sm:text-xs sm:hover:bg-hc-deep/[0.07]!"
										title={e.pending ? `${e.name} (pending approval)` : e.name}
									>
										<span
											aria-hidden="true"
											className={`hidden size-2 shrink-0 rounded-full sm:block ${e.pending ? "border-2 bg-transparent!" : ""}`}
											style={{ background: e.color, borderColor: e.color }}
										/>
										<span className="hidden shrink-0 text-hc-deep/70 sm:inline">
											{shortTime(e.startsAt, p.tz)}
										</span>
										<span
											className={`truncate font-semibold ${e.pending ? "italic opacity-80" : ""}`}
										>
											{e.name}
										</span>
										{e.signups ? (
											<Ticket
												className="size-3 shrink-0 text-hc-deep/70"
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
									href={calendarHref({
										view: "day",
										date: week[i],
										cal: p.cal,
									})}
									className="z-10 truncate px-2 font-semibold text-[10px] text-hc-teal-dark hover:underline sm:text-xs"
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
