import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { EventForm } from "@/modules/calendar/components/event-form";
import { dayOf, isYmd, parseMonth, ymd } from "@/modules/calendar/grid";
import { getChurchPlace, listCalendars } from "@/modules/calendar/queries";
import { listResources } from "@/modules/calendar/rooms/queries";
import {
	registrationForNewEvent,
	registrationsOnTheirOwn,
} from "@/modules/connections/queries";
import { whenFields } from "@/modules/registrations/when";

export const dynamic = "force-dynamic";

export default async function NewEventPage({
	searchParams,
}: {
	searchParams: Promise<{
		date?: string;
		month?: string;
		time?: string;
		signups?: string;
		/** Make an event for this registration (docs/07 § 79). */
		registration?: string;
	}>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "event.create")) notFound();
	const sp = await searchParams;
	const { timezone } = await getChurchPlace();
	const registrations = can(user, "registration.manage")
		? await registrationsOnTheirOwn(user)
		: [];
	// From a registration's Connections: start with its name, place and day.
	const fromReg =
		sp.registration && registrations.length
			? await registrationForNewEvent(user, sp.registration)
			: null;
	const regWhen = fromReg
		? whenFields(
				{
					startsAt: fromReg.startsAt,
					endsAt: fromReg.endsAt,
					allDay: fromReg.allDay,
				},
				timezone,
			)
		: null;
	const today = dayOf(new Date(), timezone);
	const m = parseMonth(sp.month);
	// Default day: the one asked for, else today if we're looking at this
	// month, else the 1st of the month being viewed.
	const date = regWhen?.startDate
		? regWhen.startDate
		: isYmd(sp.date)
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
	const back = fromReg
		? `/registrations/${fromReg.id}/connections`
		: sp.signups === "1"
			? "/registrations"
			: time
				? `/calendar?view=day&date=${date}`
				: `/calendar?month=${date.slice(0, 7)}`;

	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href={back}>
				{fromReg
					? "Connections"
					: sp.signups === "1"
						? "Registrations"
						: "Calendar"}
			</BackLink>
			<h1 className="sr-only">New event</h1>
			{calendars.length === 0 ? (
				<p className="text-muted-foreground text-sm">Add a calendar first.</p>
			) : (
				<EventForm
					calendars={calendars}
					resources={resources}
					canApprove={can(user, "event.approve")}
					canPublish={can(user, "calendar.publish")}
					canTakeSignups={can(user, "registration.manage")}
					registration={fromReg ? fromReg.id : sp.signups === "1" ? "new" : ""}
					registrations={registrations}
					cancelHref={back}
					initial={{
						name: fromReg?.name ?? "",
						calendarId:
							calendars.find((c) => c.name === "Church-wide")?.id ??
							calendars[0].id,
						startDate: date,
						allDay: fromReg?.allDay ?? false,
						startTime: regWhen?.startTime || (time ?? "18:00"),
						endDate: regWhen?.endDate ?? "",
						endTime: regWhen?.endTime || endTime,
						location: fromReg?.location ?? "",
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
