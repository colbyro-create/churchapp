import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { EventForm } from "@/modules/calendar/components/event-form";
import {
	getChurchPlace,
	getEvent,
	listCalendars,
} from "@/modules/calendar/queries";
import { formFromRule, parseRule } from "@/modules/calendar/recurrence";
import { listResources } from "@/modules/calendar/rooms/queries";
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
	const t = timingToForm(e, timezone);
	const rule = e.seriesRule ? parseRule(e.seriesRule) : null;
	const r = rule ? formFromRule(rule, t.startDate) : null;

	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href={`/calendar/events/${e.id}`}>{e.name}</BackLink>
			<h1 className="sr-only">Edit event</h1>
			<EventForm
				calendars={calendars}
				resources={resources}
				canApprove={can(user, "event.approve")}
				canPublish={can(user, "calendar.publish")}
				cancelHref={`/calendar/events/${e.id}`}
				initial={{
					id: e.id,
					name: e.name,
					calendarId: e.calendarId ?? calendars[0]?.id ?? "",
					...t,
					location: e.location ?? "",
					description: e.description ?? "",
					repeat: r?.repeat ?? "none",
					days: r?.days ?? [],
					ends: r?.ends ?? "until",
					until: r?.until ?? "",
					count: r?.count ? String(r.count) : "",
					seriesRule: e.seriesId ? (e.seriesRule ?? undefined) : undefined,
					resourceIds: e.resources.map((r) => r.id),
					hideFromPublic: e.hideFromPublic,
					visibility: e.visibility,
					featured: e.featured,
				}}
			/>
		</main>
	);
}
