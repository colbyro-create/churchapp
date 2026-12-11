import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { EventForm } from "@/modules/calendar/components/event-form";
import { dayOf, isYmd, parseMonth, ymd } from "@/modules/calendar/grid";
import { getChurchPlace, listCalendars } from "@/modules/calendar/queries";
import { listResources } from "@/modules/calendar/rooms/queries";

export const dynamic = "force-dynamic";

export default async function NewEventPage({
	searchParams,
}: {
	searchParams: Promise<{
		date?: string;
		month?: string;
		time?: string;
		signups?: string;
	}>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "event.create")) notFound();
	const sp = await searchParams;
	const { timezone } = await getChurchPlace();
	const today = dayOf(new Date(), timezone);
	const m = parseMonth(sp.month);
	// Default day: the one asked for, else today if we're looking at this
	// month, else the 1st of the month being viewed.
	const date = isYmd(sp.date)
		? sp.date
		: m && today.slice(0, 7) !== sp.month
			? ymd(m.year, m.month, 1)
			: today;
	// A time picked on the week/day grid: one hour long.
	const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(sp.time ?? "")
		? (sp.time as string)
		: null;
	const endTime = time
		? time.startsWith("23")
			? "23:59"
			: `${String(Number(time.slice(0, 2)) + 1).padStart(2, "0")}:${time.slice(3)}`
		: "19:00";
	const calendars = (await listCalendars(user)).map(
		({ id, name, color, requiresApproval, isPublic }) => ({
			id,
			name,
			color,
			requiresApproval,
			isPublic,
		}),
	);
	const resources = (await listResources(user)).map(
		({ id, name, kind, capacity }) => ({ id, name, kind, capacity }),
	);
	const back =
		sp.signups === "1"
			? "/registrations"
			: time
				? `/calendar?view=day&date=${date}`
				: `/calendar?month=${date.slice(0, 7)}`;

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<Link
				href={back}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {sp.signups === "1" ? "Registrations" : "Calendar"}
			</Link>
			<h1 className="sr-only">New event</h1>
			{calendars.length === 0 ? (
				<p className="text-muted-foreground text-sm">Add a calendar first.</p>
			) : (
				<EventForm
					calendars={calendars}
					resources={resources}
					canApprove={can(user, "event.approve")}
					canTakeSignups={can(user, "registration.manage")}
					takeSignups={sp.signups === "1"}
					cancelHref={back}
					initial={{
						name: "",
						calendarId:
							calendars.find((c) => c.name === "Church-wide")?.id ??
							calendars[0].id,
						allDay: false,
						startDate: date,
						startTime: time ?? "18:00",
						endDate: "",
						endTime,
						location: "",
						description: "",
						repeat: "none",
						days: [],
						ends: "until",
						until: "",
						count: "",
						resourceIds: [],
					}}
				/>
			)}
		</main>
	);
}
