// Members Events — the live church calendar as a full month (docs/07
// § 161). Every event shows by name in its day; long events are bars
// across the week; tap any event to open it. ‹ › flip months (?month=).
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { Ymd } from "@/modules/calendar/grid";
import type { CalWeek } from "../month-cal";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const tintBg = (color: string, pct = 20) =>
	`color-mix(in srgb, ${color} ${pct}%, transparent)`;

export function MonthCalendar({
	title,
	weeks,
	today,
	prevHref,
	nextHref,
	todayHref,
	showToday,
	feed,
	empty,
}: {
	title: string;
	weeks: CalWeek[];
	today: Ymd;
	prevHref: string | null;
	nextHref: string;
	todayHref: string;
	showToday: boolean;
	feed: string;
	empty: boolean;
}) {
	const arrow =
		"flex size-11 items-center justify-center rounded-full border border-border bg-card transition hover:bg-muted";
	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="mr-auto font-extrabold font-heading text-2xl tracking-tight">
					{title}
				</h2>
				{showToday ? (
					<Link
						href={todayHref}
						scroll={false}
						className="flex h-11 items-center rounded-full border border-border bg-card px-4 font-semibold text-sm hover:bg-muted"
					>
						Today
					</Link>
				) : null}
				{prevHref ? (
					<Link
						href={prevHref}
						scroll={false}
						className={arrow}
						aria-label="Previous month"
					>
						<ChevronLeft className="size-5" aria-hidden="true" />
					</Link>
				) : (
					<span className={`${arrow} opacity-40`} aria-hidden="true">
						<ChevronLeft className="size-5" />
					</span>
				)}
				<Link
					href={nextHref}
					scroll={false}
					className={arrow}
					aria-label="Next month"
				>
					<ChevronRight className="size-5" aria-hidden="true" />
				</Link>
			</div>

			<div
				lang="en"
				className="-mx-4 overflow-hidden border-border border-y bg-card sm:mx-0 sm:rounded-3xl sm:border"
			>
				<div className="grid grid-cols-7 border-border border-b">
					{DOW.map((d) => (
						<div
							key={d}
							className="py-2 text-center font-bold font-heading text-[11px] text-hc-accent uppercase tracking-wider md:text-xs"
						>
							{d}
						</div>
					))}
				</div>
				{weeks.map((w) => (
					<Week key={w.days[0].ymd} week={w} today={today} />
				))}
			</div>
			{empty ? (
				<p className="text-center text-muted-foreground text-sm">
					Nothing on the calendar this month yet.
				</p>
			) : (
				<p className="text-center text-muted-foreground text-xs">
					Tap an event to see the details.
				</p>
			)}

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

function Week({ week, today }: { week: CalWeek; today: Ymd }) {
	const rows = week.lanes + 2;
	return (
		<div
			className="grid min-h-24 grid-cols-7 border-border border-b last:border-b-0 md:min-h-32"
			style={{ gridTemplateRows: `auto repeat(${week.lanes}, auto) 1fr` }}
		>
			{week.days.map((d, col) => (
				<div
					key={`bg-${d.ymd}`}
					aria-hidden="true"
					className={`border-border ${col > 0 ? "border-l" : ""} ${d.inMonth ? "" : "bg-muted/60"}`}
					style={{ gridColumn: col + 1, gridRow: `1 / ${rows + 1}` }}
				/>
			))}
			{week.days.map((d, col) => (
				<div
					key={`n-${d.ymd}`}
					className="px-1 pt-1 md:px-2 md:pt-1.5"
					style={{ gridColumn: col + 1, gridRow: 1 }}
				>
					{d.inMonth ? (
						<span
							className={`inline-flex size-6 items-center justify-center rounded-full font-bold font-heading text-[13px] md:size-7 md:text-sm ${d.ymd === today ? "bg-hc-coral text-white" : ""}`}
						>
							{Number(d.ymd.slice(8))}
						</span>
					) : null}
				</div>
			))}
			{week.bars.map((b) => (
				<Link
					key={`b-${b.key}`}
					href={b.href}
					className={`mx-0.5 mb-0.5 truncate px-1.5 py-0.5 font-bold text-[10.5px] leading-tight md:text-xs ${b.fromBefore ? "rounded-l-none" : "rounded-l-md"} ${b.intoAfter ? "rounded-r-none" : "rounded-r-md"}`}
					style={{
						gridColumn: `${b.col + 1} / span ${b.span}`,
						gridRow: b.lane + 2,
						background: b.color,
						color: "#0B2E36",
					}}
				>
					{b.name}
				</Link>
			))}
			{week.days.map((d, col) =>
				d.chips.length > 0 ? (
					<ul
						key={`c-${d.ymd}`}
						className="flex min-w-0 flex-col gap-0.5 px-0.5 pb-1 md:gap-1 md:px-1"
						style={{ gridColumn: col + 1, gridRow: week.lanes + 2 }}
					>
						{d.chips.map((c) => (
							<li key={c.key}>
								<Link
									href={c.href}
									className="block hyphens-auto break-words rounded-md border-l-[3px] px-1 py-0.5 text-[10.5px] leading-[1.15] transition hover:opacity-80 md:px-1.5 md:text-xs"
									style={{
										borderColor: c.color,
										background: tintBg(c.color),
									}}
								>
									<span className="block font-semibold">{c.name}</span>
									<span className="block text-[9.5px] text-muted-foreground md:text-[11px]">
										{c.time}
										{c.signup ? " · sign up" : ""}
									</span>
								</Link>
							</li>
						))}
					</ul>
				) : null,
			)}
		</div>
	);
}
