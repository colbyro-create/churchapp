import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { EventForm } from "@/modules/calendar/components/event-form";
import {
	getChurchPlace,
	getEvent,
	listCalendars,
} from "@/modules/calendar/queries";
import { timingToForm } from "@/modules/calendar/timing";

export const dynamic = "force-dynamic";

export default async function EditEventPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "event.update")) notFound();
	const { id } = await params;
	const e = await getEvent(user, id);
	if (!e) notFound();
	if (e.servicePlanId) redirect(`/services/${e.servicePlanId}/edit`);
	const { timezone } = await getChurchPlace();
	const calendars = (await listCalendars(user)).map(({ id, name, color }) => ({
		id,
		name,
		color,
	}));
	const t = timingToForm(e, timezone);

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<Link
				href={`/calendar/events/${e.id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {e.name}
			</Link>
			<h1 className="sr-only">Edit event</h1>
			<EventForm
				calendars={calendars}
				cancelHref={`/calendar/events/${e.id}`}
				initial={{
					id: e.id,
					name: e.name,
					calendarId: e.calendarId ?? calendars[0]?.id ?? "",
					...t,
					location: e.location ?? "",
					description: e.description ?? "",
				}}
			/>
		</main>
	);
}
