import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { inkOn } from "@/modules/calendar/colors";
import { Agenda } from "@/modules/calendar/components/agenda";
import { DayPanel } from "@/modules/calendar/components/day-panel";
import { eventHref, MonthGrid } from "@/modules/calendar/components/month-grid";
import { CalendarSidePanel } from "@/modules/calendar/components/side-panel";
import {
	type GridEvent,
	TimeGrid,
} from "@/modules/calendar/components/time-grid";
import {
	CalendarToolbar,
	type CalendarView,
	calendarHref,
} from "@/modules/calendar/components/toolbar";
import {
	addDays,
	dayOf,
	daysCovered,
	isYmd,
	monthGrid,
	parseMonth,
	startOfDay,
	type Ymd,
	ymd,
} from "@/modules/calendar/grid";
import { layoutWeek } from "@/modules/calendar/layout";
import { calParam, parseCalParam } from "@/modules/calendar/nav";
import {
	type CalendarEvent,
	countPendingApprovals,
	getChurchPlace,
	listCalendars,
	listEventsInRange,
} from "@/modules/calendar/queries";
import { isAllDayRow, layoutTimed, weekOf } from "@/modules/calendar/timegrid";
import { describeTiming } from "@/modules/calendar/timing";
import { countPendingFacilityRequests } from "@/modules/facility/queries";

export const metadata: Metadata = { title: "Calendar" };
export const dynamic = "force-dynamic";

const VIEW_PARAMS: CalendarView[] = ["month", "week", "day", "list"];

export default async function CalendarPage({
	searchParams,
}: {
	searchParams: Promise<{
		month?: string;
		date?: string;
		view?: string;
		cal?: string;
	}>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "calendar.view")) notFound();
	const sp = await searchParams;
	const { timezone } = await getChurchPlace();
	const now = new Date();
	const today = dayOf(now, timezone);
	const view: CalendarView = VIEW_PARAMS.includes(sp.view as CalendarView)
		? (sp.view as CalendarView)
		: "month";
	const timeView = view === "week" || view === "day";

	// The day being looked at: ?date= (week/day, or the picked day in
	// month/list), else the 1st of ?month= (or today when that's this month).
	const pm = parseMonth(sp.month);
	const anchor: Ymd = isYmd(sp.date)
		? sp.date
		: pm && today.slice(0, 7) !== sp.month
			? ymd(pm.year, pm.month, 1)
			: today;
	const m = { year: +anchor.slice(0, 4), month: +anchor.slice(5, 7) };
	// Month view: the picked day lists under the grid (today by default).
	const picked: Ymd | null = isYmd(sp.date)
		? sp.date
		: anchor === today
			? today
			: null;

	const calendars = await listCalendars(user);
	// Several calendars can be ticked: ?cal=id1,id2 (none = all).
	const selected = parseCalParam(
		sp.cal,
		calendars.map((c) => c.id),
	);
	const cal = calParam(selected);
	const canCreate = can(user, "event.create");
	const canMove = can(user, "event.update");

	let days: Ymd[];
	if (view === "week") days = weekOf(anchor);
	else if (view === "day") days = [anchor];
	else {
		const weeks = monthGrid(m.year, m.month);
		days = [weeks[0][0], weeks[weeks.length - 1][6]];
	}
	const from = startOfDay(days[0], timezone);
	const to = startOfDay(addDays(days[days.length - 1], 1), timezone);
	const events = await listEventsInRange(user, from, to, {
		calendarIds: selected,
	});
	const [pendingCount, requestCount] = await Promise.all([
		countPendingApprovals(user),
		can(user, "facility.review")
			? countPendingFacilityRequests(user)
			: Promise.resolve(null),
	]);
	const busy =
		view === "month"
			? new Set(events.flatMap((e) => daysCovered(e, timezone)))
			: undefined;

	return (
		<main className="flex w-full flex-col gap-4">
			<CalendarToolbar
				year={m.year}
				month={m.month}
				anchor={anchor}
				view={view}
				cal={cal}
				today={today}
				canCreate={canCreate}
			/>
			<div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
				<CalendarSidePanel
					year={m.year}
					month={m.month}
					anchor={anchor}
					today={today}
					view={view}
					selected={selected}
					calendars={calendars}
					busy={busy}
					pendingCount={pendingCount}
					requestCount={requestCount}
					canManage={can(user, "calendar.manage")}
				/>
				<div className="flex min-w-0 flex-col gap-4">
					{view === "list" ? (
						<Agenda
							year={m.year}
							month={m.month}
							today={today}
							tz={timezone}
							events={events}
						/>
					) : timeView ? (
						<TimeGridView
							days={days}
							events={events}
							today={today}
							now={now}
							tz={timezone}
							cal={cal}
							canCreate={canCreate}
							canMove={canMove}
						/>
					) : (
						<>
							<MonthGrid
								year={m.year}
								month={m.month}
								today={today}
								tz={timezone}
								events={events}
								cal={cal}
								selected={picked}
							/>
							{picked ? (
								<DayPanel
									day={picked}
									today={today}
									tz={timezone}
									events={events}
									cal={cal}
									canCreate={canCreate}
								/>
							) : (
								<p className="rounded-3xl border border-dashed p-5 text-center text-muted-foreground">
									Tap a day to see what's on.
								</p>
							)}
						</>
					)}
				</div>
			</div>
		</main>
	);
}

function TimeGridView(p: {
	days: Ymd[];
	events: CalendarEvent[];
	today: Ymd;
	now: Date;
	tz: string;
	cal?: string;
	canCreate: boolean;
	canMove: boolean;
}) {
	const toGrid = (e: CalendarEvent): GridEvent => ({
		id: e.id,
		name: e.name,
		href: eventHref(e),
		color: e.color,
		ink: inkOn(e.color),
		timeLabel: describeTiming(e, p.tz),
		location: e.location,
		// Services move from their own page (they carry a team and plan).
		draggable: p.canMove && !e.servicePlanId,
		repeats: e.repeats,
		pending: e.pending,
		signups: e.signups,
	});
	const allDay = layoutWeek(
		p.days,
		p.events.filter((e) => isAllDayRow(e, p.tz)),
		p.tz,
	);
	const timed = layoutTimed(p.events, p.days, p.tz);
	const nowLocal = formatInCampusTz(p.now, p.tz, "inputDatetimeLocal").slice(
		11,
	);
	const short = (d: Ymd) =>
		new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
			weekday: "short",
			timeZone: "UTC",
		});
	return (
		<TimeGrid
			days={p.days.map((d) => ({
				ymd: d,
				label: short(d),
				num: Number(d.slice(8)),
				isToday: d === p.today,
				href: calendarHref({ view: "day", date: d, cal: p.cal }),
			}))}
			allDay={allDay.segments.map((s) => ({
				ev: toGrid(s.event),
				col: s.col,
				span: s.span,
				lane: s.lane,
				fromBefore: s.fromBefore,
				intoAfter: s.intoAfter,
			}))}
			allDayLanes={allDay.lanes}
			timed={timed.map((t) => ({
				ev: toGrid(t.event),
				day: t.day,
				startMin: t.startMin,
				endMin: t.endMin,
				lane: t.lane,
				lanes: t.lanes,
			}))}
			nowMin={
				p.days.includes(p.today)
					? Number(nowLocal.slice(0, 2)) * 60 + Number(nowLocal.slice(3, 5))
					: null
			}
			canCreate={p.canCreate}
		/>
	);
}
