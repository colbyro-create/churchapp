// One-row calendar toolbar (docs/07 § 98): Today ‹ › Month ▾ Year ▾, the
// view switch, and Create. Calendars, approvals and tools live in the side
// panel (side-panel.tsx).

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { addDays, dayTitle, monthKey, shiftMonth, type Ymd } from "../grid";
import { type CalendarView, calendarHref, VIEWS, viewHref } from "../nav";
import { weekOf, weekTitle } from "../timegrid";
import { MonthYearJump } from "./month-year-jump";

export { type CalendarView, calendarHref, VIEWS, viewHref } from "../nav";

const pill =
	"inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-4 font-medium text-base transition hover:bg-muted";

export function CalendarToolbar(p: {
	year: number;
	month: number;
	/** The day being looked at (week/day views) or a day in the month. */
	anchor: Ymd;
	view: CalendarView;
	cal?: string;
	today: Ymd;
	canCreate: boolean;
}) {
	const key = monthKey(p.year, p.month);
	const timeView = p.view === "week" || p.view === "day";
	let prevHref: string;
	let nextHref: string;
	if (timeView) {
		const step = p.view === "week" ? 7 : 1;
		prevHref = calendarHref({
			view: p.view,
			date: addDays(p.anchor, -step),
			cal: p.cal,
		});
		nextHref = calendarHref({
			view: p.view,
			date: addDays(p.anchor, step),
			cal: p.cal,
		});
	} else {
		const prev = shiftMonth(p.year, p.month, -1);
		const next = shiftMonth(p.year, p.month, 1);
		prevHref = calendarHref({
			month: monthKey(prev.year, prev.month),
			view: p.view,
			cal: p.cal,
		});
		nextHref = calendarHref({
			month: monthKey(next.year, next.month),
			view: p.view,
			cal: p.cal,
		});
	}
	const unit = timeView ? p.view : "month";
	const sub = timeView
		? p.view === "week"
			? weekTitle(weekOf(p.anchor))
			: dayTitle(p.anchor)
		: null;
	const createHref = timeView
		? `/calendar/new?date=${p.anchor}`
		: p.anchor.startsWith(key) && p.anchor !== `${key}-01`
			? `/calendar/new?date=${p.anchor}`
			: `/calendar/new?month=${key}`;
	return (
		<div className="flex flex-wrap items-center gap-2">
			{/* Arrows first, title after: they stay put whatever the month's
			    name is (docs/07 § 78). */}
			<Link href={calendarHref({ view: p.view, cal: p.cal })} className={pill}>
				Today
			</Link>
			<Link
				href={prevHref}
				className={`${pill} w-11 shrink-0 px-0`}
				aria-label={`Previous ${unit}`}
			>
				<ChevronLeft className="size-5" />
			</Link>
			<Link
				href={nextHref}
				className={`${pill} w-11 shrink-0 px-0`}
				aria-label={`Next ${unit}`}
			>
				<ChevronRight className="size-5" />
			</Link>
			<div className="flex min-w-0 flex-col sm:ml-1">
				<MonthYearJump
					year={p.year}
					month={p.month}
					anchor={p.anchor}
					view={p.view}
					cal={p.cal}
					thisYear={Number(p.today.slice(0, 4))}
				/>
				{sub ? (
					<span className="px-1 text-muted-foreground text-sm">{sub}</span>
				) : null}
			</div>
			<div className="ml-auto flex items-center gap-2 max-md:w-full max-md:justify-between">
				<div className="inline-flex rounded-full border border-border bg-card p-1 text-base">
					{VIEWS.map((v) => (
						<Link
							key={v}
							href={viewHref(v, p.anchor, p.cal)}
							aria-current={p.view === v ? "page" : undefined}
							className={`inline-flex h-9 items-center rounded-full px-3 font-medium capitalize sm:px-4 ${p.view === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
						>
							{v}
						</Link>
					))}
				</div>
				{p.canCreate ? (
					<Link
						href={createHref}
						className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-hc-teal-dark px-4 font-bold font-heading text-base text-white shadow-sm transition hover:brightness-110 sm:px-5"
					>
						<Plus className="size-5" aria-hidden="true" />{" "}
						<span className="max-sm:sr-only">Create</span>
					</Link>
				) : null}
			</div>
		</div>
	);
}
