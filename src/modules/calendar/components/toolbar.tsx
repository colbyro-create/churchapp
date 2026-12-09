import {
	ChevronLeft,
	ChevronRight,
	Plus,
	Settings2,
	Share2,
} from "lucide-react";
import Link from "next/link";
import { monthKey, monthTitle, shiftMonth } from "../grid";

export type CalendarView = "month" | "list";

export function calendarHref(p: {
	month?: string;
	view?: CalendarView;
	cal?: string;
}) {
	const q = new URLSearchParams();
	if (p.month) q.set("month", p.month);
	if (p.view && p.view !== "month") q.set("view", p.view);
	if (p.cal) q.set("cal", p.cal);
	const s = q.toString();
	return s ? `/calendar?${s}` : "/calendar";
}

const pill =
	"inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 font-medium text-sm transition hover:bg-muted";

export function CalendarToolbar(p: {
	year: number;
	month: number;
	view: CalendarView;
	cal?: string;
	canCreate: boolean;
	canManage: boolean;
}) {
	const prev = shiftMonth(p.year, p.month, -1);
	const next = shiftMonth(p.year, p.month, 1);
	const key = monthKey(p.year, p.month);
	const [name, year] = monthTitle(p.year, p.month).split(" ");
	return (
		<div className="flex flex-wrap items-center gap-2">
			<h1 className="mr-auto font-bold font-heading text-3xl tracking-tight sm:text-4xl">
				{name} <span className="text-hc-teal">{year}</span>
			</h1>
			<div className="flex items-center gap-1.5">
				<Link
					href={calendarHref({ view: p.view, cal: p.cal })}
					className={pill}
				>
					Today
				</Link>
				<Link
					href={calendarHref({
						month: monthKey(prev.year, prev.month),
						view: p.view,
						cal: p.cal,
					})}
					className={`${pill} w-9 px-0`}
					aria-label="Previous month"
				>
					<ChevronLeft className="size-4" />
				</Link>
				<Link
					href={calendarHref({
						month: monthKey(next.year, next.month),
						view: p.view,
						cal: p.cal,
					})}
					className={`${pill} w-9 px-0`}
					aria-label="Next month"
				>
					<ChevronRight className="size-4" />
				</Link>
			</div>
			<div className="flex w-full items-center gap-1.5 sm:w-auto">
				<div className="inline-flex rounded-full border border-border bg-card p-0.5 text-sm">
					{(["month", "list"] as const).map((v) => (
						<Link
							key={v}
							href={calendarHref({ month: key, view: v, cal: p.cal })}
							aria-current={p.view === v ? "page" : undefined}
							className={`rounded-full px-3 py-1.5 font-medium capitalize ${p.view === v ? "bg-hc-teal text-hc-deep" : "text-muted-foreground hover:text-foreground"}`}
						>
							{v}
						</Link>
					))}
				</div>
				<Link href={`/calendar/share?month=${key}`} className={pill}>
					<Share2 className="size-4" aria-hidden="true" />
					<span>Share</span>
				</Link>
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
						href={`/calendar/new?month=${key}`}
						className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-full bg-hc-coral px-4 font-bold font-heading text-sm text-hc-deep shadow-md transition hover:brightness-105 sm:ml-0"
					>
						<Plus className="size-4" aria-hidden="true" /> Create
					</Link>
				) : null}
			</div>
		</div>
	);
}
