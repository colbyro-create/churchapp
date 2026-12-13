import {
	CalendarCheck,
	ChevronLeft,
	ChevronRight,
	DoorOpen,
	KeyRound,
	Plus,
	Settings2,
	Share2,
} from "lucide-react";
import Link from "next/link";
import {
	addDays,
	dayTitle,
	monthKey,
	monthTitle,
	shiftMonth,
	type Ymd,
} from "../grid";
import { weekOf, weekTitle } from "../timegrid";

export type CalendarView = "month" | "week" | "day" | "list";
export const VIEWS: CalendarView[] = ["month", "week", "day", "list"];

export function calendarHref(p: {
	month?: string;
	date?: string;
	view?: CalendarView;
	cal?: string;
}) {
	const q = new URLSearchParams();
	if (p.month) q.set("month", p.month);
	if (p.date) q.set("date", p.date);
	if (p.view && p.view !== "month") q.set("view", p.view);
	if (p.cal) q.set("cal", p.cal);
	const s = q.toString();
	return s ? `/calendar?${s}` : "/calendar";
}

const pill =
	"inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 font-medium text-sm transition hover:bg-muted";

/** Link to `view`, keeping the day being looked at. */
export function viewHref(view: CalendarView, anchor: Ymd, cal?: string) {
	return view === "week" || view === "day"
		? calendarHref({ view, date: anchor, cal })
		: calendarHref({ view, month: anchor.slice(0, 7), cal });
}

export function CalendarToolbar(p: {
	year: number;
	month: number;
	/** The day being looked at (week/day views) or a day in the month. */
	anchor: Ymd;
	view: CalendarView;
	cal?: string;
	canCreate: boolean;
	canManage: boolean;
	/** Events waiting for this person's approval (0 hides the button). */
	pendingCount?: number;
	/** Facility requests waiting (docs/07 § 52); null hides the button. */
	requestCount?: number | null;
}) {
	const key = monthKey(p.year, p.month);
	let title: React.ReactNode;
	let prevHref: string;
	let nextHref: string;
	let unit: string;
	if (p.view === "week" || p.view === "day") {
		const step = p.view === "week" ? 7 : 1;
		unit = p.view;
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
		const text =
			p.view === "week" ? weekTitle(weekOf(p.anchor)) : dayTitle(p.anchor);
		const cut = text.lastIndexOf(p.view === "week" ? ", " : " ");
		title = (
			<>
				{text.slice(0, cut + 1)}
				<span className="text-hc-teal">{text.slice(cut + 1)}</span>
			</>
		);
	} else {
		const prev = shiftMonth(p.year, p.month, -1);
		const next = shiftMonth(p.year, p.month, 1);
		unit = "month";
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
		const [name, year] = monthTitle(p.year, p.month).split(" ");
		title = (
			<>
				{name} <span className="text-hc-teal">{year}</span>
			</>
		);
	}
	const createHref =
		p.view === "week" || p.view === "day"
			? `/calendar/new?date=${p.anchor}`
			: `/calendar/new?month=${key}`;
	return (
		<div className="flex flex-wrap items-center gap-2">
			<h1 className="mr-auto font-bold font-heading text-2xl tracking-tight sm:text-4xl">
				{title}
			</h1>
			<div className="flex w-full items-center gap-1.5 sm:w-auto">
				<Link
					href={calendarHref({ view: p.view, cal: p.cal })}
					className={pill}
				>
					Today
				</Link>
				<Link
					href={prevHref}
					className={`${pill} w-9 px-0`}
					aria-label={`Previous ${unit}`}
				>
					<ChevronLeft className="size-4" />
				</Link>
				<Link
					href={nextHref}
					className={`${pill} w-9 px-0`}
					aria-label={`Next ${unit}`}
				>
					<ChevronRight className="size-4" />
				</Link>
				{p.canCreate ? (
					<Link
						href={createHref}
						className="ml-auto inline-flex h-11 sm:hidden items-center gap-1.5 rounded-full bg-hc-coral px-4 font-bold font-heading text-base text-hc-deep shadow-md transition hover:brightness-105"
					>
						<Plus className="size-4" aria-hidden="true" /> Create
					</Link>
				) : null}
			</div>
			<div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
				<div className="inline-flex rounded-full border border-border bg-card p-0.5 text-sm">
					{VIEWS.map((v) => (
						<Link
							key={v}
							href={viewHref(v, p.anchor, p.cal)}
							aria-current={p.view === v ? "page" : undefined}
							className={`rounded-full px-2.5 py-1.5 font-medium capitalize sm:px-3 ${p.view === v ? "bg-hc-teal text-hc-deep" : "text-muted-foreground hover:text-foreground"}`}
						>
							{v}
						</Link>
					))}
				</div>
				<Link
					href={`/calendar/share?month=${key}`}
					className={`${pill} max-sm:w-9 max-sm:px-0`}
					aria-label="Share"
				>
					<Share2 className="size-4" aria-hidden="true" />
					<span className="max-sm:hidden">Share</span>
				</Link>
				<Link
					href="/calendar/rooms"
					className={`${pill} max-sm:w-9 max-sm:px-0`}
					aria-label="Rooms & equipment"
				>
					<DoorOpen className="size-4" aria-hidden="true" />
					<span className="max-sm:hidden">Rooms</span>
				</Link>
				{p.pendingCount ? (
					<Link
						href="/calendar/approvals"
						className={`${pill} border-hc-sun`}
						aria-label={`Approvals: ${p.pendingCount} waiting`}
					>
						<CalendarCheck className="size-4" aria-hidden="true" />
						<span className="max-sm:hidden">Approvals</span>
						<span className="rounded-full bg-hc-sun px-1.5 font-bold text-hc-deep text-xs">
							{p.pendingCount}
						</span>
					</Link>
				) : null}
				{p.requestCount != null ? (
					<Link
						href="/calendar/requests"
						className={`${pill} max-sm:w-9 max-sm:px-0 ${p.requestCount ? "border-hc-coral" : ""}`}
						aria-label={
							p.requestCount
								? `Facility requests: ${p.requestCount} waiting`
								: "Facility requests"
						}
					>
						<KeyRound className="size-4" aria-hidden="true" />
						<span className="max-sm:hidden">Requests</span>
						{p.requestCount ? (
							<span className="rounded-full bg-hc-coral px-1.5 font-bold text-hc-deep text-xs">
								{p.requestCount}
							</span>
						) : null}
					</Link>
				) : null}
				{p.canManage ? (
					<Link
						href="/calendar/calendars"
						className={`${pill} w-9 px-0`}
						aria-label="Manage calendars"
					>
						<Settings2 className="size-4" />
					</Link>
				) : null}
				{p.canCreate ? (
					<Link
						href={createHref}
						className="inline-flex h-10 max-sm:hidden items-center gap-1.5 rounded-full bg-hc-coral px-4 font-bold font-heading text-sm text-hc-deep shadow-md transition hover:brightness-105"
					>
						<Plus className="size-4" aria-hidden="true" /> Create
					</Link>
				) : null}
			</div>
		</div>
	);
}
