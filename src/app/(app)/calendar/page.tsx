import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Agenda } from "@/modules/calendar/components/agenda";
import { CalendarChips } from "@/modules/calendar/components/calendar-chips";
import { MonthGrid } from "@/modules/calendar/components/month-grid";
import {
	CalendarToolbar,
	type CalendarView,
} from "@/modules/calendar/components/toolbar";
import {
	addDays,
	dayOf,
	monthGrid,
	monthKey,
	parseMonth,
	startOfDay,
} from "@/modules/calendar/grid";
import {
	getChurchPlace,
	listCalendars,
	listEventsInRange,
} from "@/modules/calendar/queries";

export const metadata: Metadata = { title: "Calendar" };
export const dynamic = "force-dynamic";

export default async function CalendarPage({
	searchParams,
}: {
	searchParams: Promise<{ month?: string; view?: string; cal?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "calendar.view")) notFound();
	const sp = await searchParams;
	const { timezone } = await getChurchPlace();
	const today = dayOf(new Date(), timezone);
	const m = parseMonth(sp.month) ?? {
		year: +today.slice(0, 4),
		month: +today.slice(5, 7),
	};
	const view: CalendarView = sp.view === "list" ? "list" : "month";
	const calendars = await listCalendars(user);
	const cal = calendars.some((c) => c.id === sp.cal) ? sp.cal : undefined;

	const weeks = monthGrid(m.year, m.month);
	const from = startOfDay(weeks[0][0], timezone);
	const to = startOfDay(addDays(weeks[weeks.length - 1][6], 1), timezone);
	const events = await listEventsInRange(user, from, to, {
		calendarIds: cal ? [cal] : undefined,
	});
	const key = monthKey(m.year, m.month);

	return (
		<main className="mx-auto flex w-full max-w-6xl flex-col gap-4">
			<CalendarToolbar
				year={m.year}
				month={m.month}
				view={view}
				cal={cal}
				canCreate={can(user, "event.create")}
				canManage={can(user, "calendar.manage")}
			/>
			<CalendarChips calendars={calendars} month={key} view={view} cal={cal} />
			{view === "list" ? (
				<Agenda
					year={m.year}
					month={m.month}
					today={today}
					tz={timezone}
					events={events}
				/>
			) : (
				<MonthGrid
					year={m.year}
					month={m.month}
					today={today}
					tz={timezone}
					events={events}
					cal={cal}
				/>
			)}
		</main>
	);
}
