// Left side panel of the leader calendar (docs/07 § 98): a mini month to
// jump to any day, calendar tick boxes, "Needs you" (approvals + facility
// requests) and labelled tools. On phones it folds into a
// "Calendars & tools" button.

import {
	CalendarCheck,
	Check,
	ChevronLeft,
	ChevronRight,
	DoorOpen,
	KeyRound,
	Settings2,
	Share2,
	SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { monthGrid, monthKey, monthTitle, shiftMonth, type Ymd } from "../grid";
import {
	type CalendarView,
	calendarHref,
	calParam,
	toggleCal,
	viewHref,
} from "../nav";
import type { CalendarRow } from "../queries";

type Props = {
	year: number;
	month: number;
	anchor: Ymd;
	today: Ymd;
	view: CalendarView;
	/** Ticked calendar ids; undefined = all. */
	selected?: string[];
	calendars: CalendarRow[];
	/** Days in the shown month with something on them (month view only). */
	busy?: Set<Ymd>;
	pendingCount: number;
	/** null = can't review facility requests. */
	requestCount: number | null;
	canManage: boolean;
};

export function CalendarSidePanel(p: Props) {
	const filtered = p.selected
		? `${p.selected.length} of ${p.calendars.length}`
		: null;
	return (
		<>
			{/* Phone + small iPad: folded away. */}
			<details className="group rounded-3xl border border-border bg-card lg:hidden">
				<summary className="flex h-12 cursor-pointer list-none items-center gap-2 px-4 font-semibold [&::-webkit-details-marker]:hidden">
					<SlidersHorizontal className="size-5" aria-hidden="true" />
					Calendars &amp; tools
					{filtered ? (
						<span className="rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground text-xs">
							{filtered}
						</span>
					) : null}
					{p.pendingCount || p.requestCount ? (
						<span className="rounded-full bg-hc-sun px-2 py-0.5 font-bold text-hc-deep text-xs">
							{p.pendingCount + (p.requestCount ?? 0)} waiting
						</span>
					) : null}
					<ChevronRight
						className="ml-auto size-5 text-muted-foreground transition group-open:rotate-90"
						aria-hidden="true"
					/>
				</summary>
				<div className="grid gap-5 border-border border-t p-4 sm:grid-cols-2">
					<Body {...p} />
				</div>
			</details>
			{/* Wide screens: always open on the left. */}
			<aside
				aria-label="Calendars and tools"
				className="flex flex-col gap-5 max-lg:hidden"
			>
				<MiniMonth {...p} />
				<Body {...p} />
			</aside>
		</>
	);
}

function Body(p: Props) {
	const allIds = p.calendars.map((c) => c.id);
	return (
		<>
			<section aria-labelledby="cal-list" className="flex flex-col gap-1">
				<div className="flex items-center justify-between px-1">
					<h2 id="cal-list" className="font-bold font-heading text-base">
						Calendars
					</h2>
					{p.selected ? (
						<Link
							href={viewHref(p.view, p.anchor)}
							className="rounded-full px-2 py-1 font-medium text-hc-accent text-sm hover:bg-muted"
						>
							Show all
						</Link>
					) : null}
				</div>
				<ul className="flex flex-col">
					{p.calendars.map((c) => {
						const on = !p.selected || p.selected.includes(c.id);
						return (
							<li key={c.id}>
								<Link
									href={viewHref(
										p.view,
										p.anchor,
										calParam(toggleCal(p.selected, c.id, allIds)),
									)}
									aria-label={`${c.name}: ${on ? "shown, tap to hide" : "hidden, tap to show"}`}
									className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-muted"
								>
									<span
										aria-hidden="true"
										className="flex size-5 shrink-0 items-center justify-center rounded-md border-2"
										style={{
											borderColor: c.color,
											background: on ? c.color : "transparent",
										}}
									>
										{on ? (
											<Check className="size-3.5 text-white" strokeWidth={3} />
										) : null}
									</span>
									<span
										className={`min-w-0 flex-1 truncate ${on ? "font-medium" : "text-muted-foreground"}`}
									>
										{c.name}
									</span>
								</Link>
							</li>
						);
					})}
				</ul>
			</section>

			<div className="flex flex-col gap-5">
				{p.pendingCount || p.requestCount != null ? (
					<section aria-labelledby="needs-you" className="flex flex-col gap-1">
						<h2
							id="needs-you"
							className="px-1 font-bold font-heading text-base"
						>
							Needs you
						</h2>
						{p.pendingCount ? (
							<ToolLink
								href="/calendar/approvals"
								icon={<CalendarCheck className="size-5" aria-hidden="true" />}
								label="Approvals"
								count={p.pendingCount}
								tone="bg-hc-sun"
							/>
						) : null}
						{p.requestCount != null ? (
							<ToolLink
								href="/calendar/requests"
								icon={<KeyRound className="size-5" aria-hidden="true" />}
								label="Facility requests"
								count={p.requestCount}
								tone="bg-hc-coral"
							/>
						) : null}
					</section>
				) : null}

				<section aria-labelledby="cal-tools" className="flex flex-col gap-1">
					<h2 id="cal-tools" className="px-1 font-bold font-heading text-base">
						Tools
					</h2>
					<ToolLink
						href="/calendar/rooms"
						icon={<DoorOpen className="size-5" aria-hidden="true" />}
						label="Rooms & equipment"
					/>
					<ToolLink
						href={`/calendar/share?month=${monthKey(p.year, p.month)}`}
						icon={<Share2 className="size-5" aria-hidden="true" />}
						label="Share the calendar"
					/>
					{p.canManage ? (
						<ToolLink
							href="/calendar/calendars"
							icon={<Settings2 className="size-5" aria-hidden="true" />}
							label="Manage calendars"
						/>
					) : null}
				</section>
			</div>
		</>
	);
}

function ToolLink(p: {
	href: string;
	icon: React.ReactNode;
	label: string;
	count?: number;
	tone?: string;
}) {
	return (
		<Link
			href={p.href}
			className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 font-medium hover:bg-muted"
			aria-label={p.count ? `${p.label}: ${p.count} waiting` : undefined}
		>
			<span className="text-muted-foreground">{p.icon}</span>
			<span className="min-w-0 flex-1 truncate">{p.label}</span>
			{p.count ? (
				<span
					className={`rounded-full px-2 py-0.5 font-bold text-hc-deep text-xs ${p.tone}`}
				>
					{p.count}
				</span>
			) : null}
		</Link>
	);
}

const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

function MiniMonth(p: Props) {
	const cal = calParam(p.selected);
	const weeks = monthGrid(p.year, p.month);
	const key = monthKey(p.year, p.month);
	const prev = shiftMonth(p.year, p.month, -1);
	const next = shiftMonth(p.year, p.month, 1);
	const monthLink = (y: number, m: number) =>
		calendarHref({ month: monthKey(y, m), view: "month", cal });
	// Tapping a day keeps the view: week/day move there; month and list
	// pick that day.
	const dayLink = (d: Ymd) => calendarHref({ view: p.view, date: d, cal });
	return (
		<section
			aria-label="Pick a day"
			className="rounded-3xl border border-border bg-card p-3"
		>
			<div className="mb-1 flex items-center justify-between">
				<Link
					href={monthLink(prev.year, prev.month)}
					aria-label="Previous month"
					className="flex size-9 items-center justify-center rounded-full hover:bg-muted"
				>
					<ChevronLeft className="size-4" />
				</Link>
				<span className="font-bold font-heading text-sm">
					{monthTitle(p.year, p.month)}
				</span>
				<Link
					href={monthLink(next.year, next.month)}
					aria-label="Next month"
					className="flex size-9 items-center justify-center rounded-full hover:bg-muted"
				>
					<ChevronRight className="size-4" />
				</Link>
			</div>
			<div className="grid grid-cols-7 text-center text-xs">
				{LETTERS.map((l, i) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed week letters
						key={i}
						className="py-1 font-semibold text-muted-foreground"
					>
						{l}
					</span>
				))}
				{weeks.flat().map((d) => {
					const inMonth = d.startsWith(key);
					const isToday = d === p.today;
					const picked = d === p.anchor && !isToday;
					return (
						<Link
							key={d}
							href={dayLink(d)}
							aria-label={d}
							aria-current={d === p.anchor ? "date" : undefined}
							className={`relative mx-auto flex size-8 items-center justify-center rounded-full text-[13px] tabular-nums ${
								isToday
									? "bg-hc-teal-dark font-bold text-white"
									: picked
										? "bg-foreground font-bold text-background"
										: inMonth
											? "hover:bg-muted"
											: "text-muted-foreground/50 hover:bg-muted"
							}`}
						>
							{Number(d.slice(8))}
							{p.busy?.has(d) && !isToday && !picked ? (
								<span
									aria-hidden="true"
									className="absolute bottom-0.5 size-1 rounded-full bg-hc-teal"
								/>
							) : null}
						</Link>
					);
				})}
			</div>
		</section>
	);
}
