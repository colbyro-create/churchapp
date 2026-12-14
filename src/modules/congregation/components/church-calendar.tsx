"use client";

// Church calendar on the members Events page (docs/07 § 87): a Week strip of
// days to swipe, or a Month grid, with dots on days that have events. Tap a
// day to list its events. "Add to my calendar" subscribes the phone.

import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	addDays,
	monthGrid,
	monthTitle,
	weekday,
	type Ymd,
} from "@/modules/calendar/grid";
import { Badge, EventRow } from "./ui";

export type CalItem = {
	key: string;
	href: string;
	name: string;
	meta: string;
	color: string;
	imageUrl: string | null;
	startsAt: Date;
	signup: boolean;
};

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WD1 = ["S", "M", "T", "W", "T", "F", "S"];

function longDay(day: Ymd) {
	const [y, m, d] = day.split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
		timeZone: "UTC",
	});
}

export function ChurchCalendar({
	today,
	last,
	days,
	months,
	timezone,
	feed,
}: {
	today: Ymd;
	last: Ymd;
	days: Record<Ymd, CalItem[]>;
	/** "2026-12" … months the Month view can show. */
	months: string[];
	timezone: string;
	feed: string;
}) {
	const firstBusy = useMemo(
		() => Object.keys(days).sort()[0] ?? today,
		[days, today],
	);
	const [view, setView] = useState<"week" | "month">("week");
	const [selected, setSelected] = useState<Ymd>(firstBusy);
	const [month, setMonth] = useState(firstBusy.slice(0, 7));
	const strip = useRef<HTMLDivElement>(null);

	const stripDays = useMemo(() => {
		const out: Ymd[] = [];
		for (let d = today; d <= last && out.length < 120; d = addDays(d, 1))
			out.push(d);
		return out;
	}, [today, last]);

	// Keep the chosen day in view in the swipe strip — scroll only the strip,
	// never the page.
	useEffect(() => {
		if (view !== "week") return;
		const box = strip.current;
		const el = box?.querySelector<HTMLElement>(`[data-day="${selected}"]`);
		if (!box || !el) return;
		const left =
			el.offsetLeft - box.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2;
		box.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
	}, [selected, view]);

	const pick = (d: Ymd) => {
		setSelected(d);
		setMonth(d.slice(0, 7));
	};
	const mi = months.indexOf(month);
	const [y, m] = month.split("-").map(Number);
	const list = days[selected] ?? [];

	return (
		<div className="flex flex-col gap-4">
			<fieldset className="flex w-fit gap-1 rounded-full border-0 bg-muted p-1">
				<legend className="sr-only">Calendar view</legend>
				{(["week", "month"] as const).map((v) => (
					<button
						key={v}
						type="button"
						aria-pressed={view === v}
						onClick={() => setView(v)}
						className={`h-11 rounded-full px-6 font-bold font-heading text-sm transition ${view === v ? "bg-hc-deep text-white shadow-sm dark:bg-white dark:text-hc-deep" : "text-muted-foreground hover:text-foreground"}`}
					>
						{v === "week" ? "Week" : "Month"}
					</button>
				))}
			</fieldset>

			{view === "week" ? (
				<div
					ref={strip}
					className="hc-scroll-row -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0"
				>
					{stripDays.map((d) => {
						const on = d === selected;
						const busy = (days[d]?.length ?? 0) > 0;
						return (
							<button
								key={d}
								type="button"
								data-day={d}
								onClick={() => pick(d)}
								aria-pressed={on}
								aria-label={`${longDay(d)}${busy ? `, ${days[d].length} events` : ""}`}
								className={`flex w-14 shrink-0 snap-start flex-col items-center gap-0.5 rounded-2xl py-2.5 transition ${on ? "bg-hc-teal text-white shadow-md" : "hc-card hover:bg-accent"}`}
							>
								<span
									className={`text-xs ${on ? "text-white/85" : "text-muted-foreground"}`}
								>
									{d === today ? "Today" : WD[weekday(d)]}
								</span>
								<span className="font-extrabold font-heading text-lg leading-none">
									{Number(d.slice(8))}
								</span>
								<span
									aria-hidden="true"
									className={`mt-0.5 size-1.5 rounded-full ${busy ? (on ? "bg-white" : "bg-hc-coral") : "bg-transparent"}`}
								/>
							</button>
						);
					})}
				</div>
			) : (
				<div className="hc-card p-3 sm:p-4">
					<div className="mb-2 flex items-center justify-between gap-2">
						<button
							type="button"
							onClick={() => mi > 0 && setMonth(months[mi - 1])}
							disabled={mi <= 0}
							aria-label="Previous month"
							className="flex size-11 items-center justify-center rounded-full hover:bg-accent disabled:opacity-30"
						>
							<ChevronLeft className="size-5" aria-hidden="true" />
						</button>
						<p className="font-extrabold font-heading text-lg">
							{monthTitle(y, m)}
						</p>
						<button
							type="button"
							onClick={() => mi < months.length - 1 && setMonth(months[mi + 1])}
							disabled={mi >= months.length - 1}
							aria-label="Next month"
							className="flex size-11 items-center justify-center rounded-full hover:bg-accent disabled:opacity-30"
						>
							<ChevronRight className="size-5" aria-hidden="true" />
						</button>
					</div>
					<div className="grid grid-cols-7 gap-1 text-center">
						{WD1.map((w, i) => (
							<span
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed weekday header
								key={i}
								className="py-1 font-bold font-heading text-muted-foreground text-xs"
							>
								{w}
							</span>
						))}
						{monthGrid(y, m)
							.flat()
							.map((d) => {
								const inMonth = d.slice(0, 7) === month;
								const inRange = d >= today && d <= last;
								const busy = (days[d]?.length ?? 0) > 0;
								const on = d === selected;
								if (!inMonth) return <span key={d} aria-hidden="true" />;
								return (
									<button
										key={d}
										type="button"
										disabled={!inRange}
										onClick={() => pick(d)}
										aria-pressed={on}
										aria-label={`${longDay(d)}${busy ? `, ${days[d].length} events` : ""}`}
										className={`relative flex aspect-square max-h-14 w-full flex-col items-center justify-center rounded-xl font-semibold text-sm transition disabled:opacity-35 ${on ? "bg-hc-deep text-white dark:bg-white dark:text-hc-deep" : "hover:bg-accent"} ${d === today && !on ? "ring-2 ring-hc-coral" : ""}`}
									>
										{Number(d.slice(8))}
										<span
											aria-hidden="true"
											className={`absolute bottom-1.5 size-1.5 rounded-full ${busy ? (on ? "bg-hc-sun" : "bg-hc-teal") : "bg-transparent"}`}
										/>
									</button>
								);
							})}
					</div>
				</div>
			)}

			<div className="flex flex-col gap-2">
				<h3 className="font-bold font-heading text-muted-foreground text-sm">
					{selected === today ? "Today" : longDay(selected)}
				</h3>
				{list.length === 0 ? (
					<p className="hc-card p-4 text-muted-foreground text-sm">
						Nothing on the calendar this day.
					</p>
				) : (
					<ul className="grid gap-2 md:grid-cols-2">
						{list.map((e) => (
							<li key={e.key}>
								<EventRow
									href={e.href}
									imageUrl={e.imageUrl}
									color={e.color}
									name={e.name}
									date={e.startsAt}
									timezone={timezone}
									meta={e.meta}
									badge={e.signup ? <Badge tone="coral">Sign-ups</Badge> : null}
								/>
							</li>
						))}
					</ul>
				)}
			</div>

			<a
				href={feed}
				className="flex h-14 items-center justify-center gap-2 rounded-full bg-hc-teal-dark px-6 font-bold font-heading text-base text-white shadow-sm transition hover:bg-hc-teal-dark/90"
			>
				<CalendarPlus className="size-5" aria-hidden="true" />
				Add to my calendar
			</a>
			<p className="-mt-2 text-center text-muted-foreground text-xs">
				Subscribe once and new church events show up on their own.
			</p>
		</div>
	);
}
