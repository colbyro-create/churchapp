import Link from "next/link";
import type { CalendarRow } from "../queries";
import { type CalendarView, viewHref } from "./toolbar";

/** Tap a calendar to show only it; tap again (or All) to show everything. */
export function CalendarChips(p: {
	calendars: CalendarRow[];
	anchor: string;
	view: CalendarView;
	cal?: string;
}) {
	return (
		<nav aria-label="Calendars" className="flex flex-wrap gap-2">
			<Link
				href={viewHref(p.view, p.anchor)}
				aria-current={!p.cal ? "true" : undefined}
				className={`rounded-full border px-3 py-1 font-medium text-sm ${!p.cal ? "border-transparent bg-foreground text-background" : "border-border bg-card hover:bg-muted"}`}
			>
				All
			</Link>
			{p.calendars.map((c) => {
				const on = p.cal === c.id;
				return (
					<Link
						key={c.id}
						href={viewHref(p.view, p.anchor, on ? undefined : c.id)}
						aria-current={on ? "true" : undefined}
						className={`flex items-center gap-2 rounded-full border px-3 py-1 font-medium text-sm ${on ? "border-foreground bg-card" : "border-border bg-card hover:bg-muted"} ${p.cal && !on ? "opacity-60" : ""}`}
					>
						<span
							aria-hidden="true"
							className="size-3 rounded-full"
							style={{ background: c.color }}
						/>
						{c.name}
					</Link>
				);
			})}
		</nav>
	);
}
