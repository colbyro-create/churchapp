// The members Events month calendar (docs/07 § 161): every day box shows
// its events by name. All-day and multi-day events are bars across the
// week; timed events are chips in their day (earliest first). Nothing is
// hidden behind "+N more" — a busy day's box just grows. Pure; unit-tested.

import { monthGrid, type Span, type Ymd } from "@/modules/calendar/grid";
import { layoutWeek } from "@/modules/calendar/layout";
import { compactTime } from "@/modules/calendar/share/month-plan";

export type CalEvent = Span & {
	key: string;
	name: string;
	color: string;
	href: string;
	signup: boolean;
};

export type CalBar = {
	key: string;
	name: string;
	color: string;
	href: string;
	col: number;
	span: number;
	lane: number;
	fromBefore: boolean;
	intoAfter: boolean;
};
export type CalChip = {
	key: string;
	name: string;
	time: string;
	color: string;
	href: string;
	signup: boolean;
};
export type CalDay = { ymd: Ymd; inMonth: boolean; chips: CalChip[] };
export type CalWeek = { days: CalDay[]; bars: CalBar[]; lanes: number };

export function planMonth(
	year: number,
	month: number,
	events: CalEvent[],
	tz: string,
): CalWeek[] {
	return monthGrid(year, month).map((week) => {
		const { segments } = layoutWeek(week, events, tz);
		const filled = segments.filter((s) => s.filled);
		const bars: CalBar[] = filled.map((s) => ({
			key: s.event.key,
			name: s.event.name,
			color: s.event.color,
			href: s.event.href,
			col: s.col,
			span: s.span,
			lane: s.lane,
			fromBefore: s.fromBefore,
			intoAfter: s.intoAfter,
		}));
		const lanes = filled.reduce((m, s) => Math.max(m, s.lane + 1), 0);
		const days: CalDay[] = week.map((ymd, col) => {
			const inMonth = Number(ymd.slice(5, 7)) === month;
			const chips = inMonth
				? segments
						.filter((s) => !s.filled && s.col === col)
						.map((s) => s.event)
						.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
						.map((e) => ({
							key: e.key,
							name: e.name,
							time: compactTime(e.startsAt, tz),
							color: e.color,
							href: e.href,
							signup: e.signup,
						}))
				: [];
			return { ymd, inMonth, chips };
		});
		return { days, bars, lanes };
	});
}
