// Set up → Date & calendar (docs/07 § 97): is it on the church calendar?
// Connect an event that's already there, make a new one, or keep it off
// the calendar with its own dates. Services (a plan for serve teams),
// check-in and a group event are connected here too (docs/07 § 113).

import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { RegistrationConnections } from "@/modules/connections/components/panels";
import { AboutForm } from "@/modules/registrations/components/about-form";
import { getRegistrationConfig } from "@/modules/registrations/queries";
import { whenFields } from "@/modules/registrations/when";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Date & calendar · Registration" };

export default async function DateAndCalendarPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ saved?: string; new?: string; msg?: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const { saved, new: isNew, msg } = await searchParams;
	const r = await getRegistrationConfig(user, id);
	if (!r) notFound();
	const { timezone } = await getChurchPlace();
	const here = `/registrations/${r.id}/configuration/calendar`;
	const panel = await RegistrationConnections({
		user,
		registrationId: r.id,
		back: here,
	});

	return (
		<>
			{isNew ? (
				<p className="rounded-2xl bg-hc-teal/15 p-3 text-sm">
					Saved as a <strong>draft</strong> — only leaders can see it. Next:
					when is it? Put it on the church calendar, or give it its own dates.
				</p>
			) : null}
			{msg ? (
				<p
					role="alert"
					className="rounded-2xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg.slice(0, 300)}
				</p>
			) : null}
			{saved ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3 text-sm"
				>
					<CheckCircle2 className="size-4" aria-hidden /> Saved.
				</p>
			) : null}
			<p className="text-muted-foreground">
				{r.event
					? "It's on the church calendar. Its dates, place and picture come from the event."
					: "Connect it to the calendar, Services, a check-in or a group event — or keep it on its own with its own dates below."}
			</p>
			{panel}
			{r.event ? null : (
				<section className="flex flex-col gap-3 rounded-3xl bg-muted/50 p-4">
					<h3 className="font-bold font-heading text-lg">Its own dates</h3>
					<AboutForm
						parts={["dates"]}
						back={here}
						submitLabel="Save dates"
						initial={{
							id: r.id,
							name: r.name ?? "",
							description: r.description ?? "",
							location: r.location ?? "",
							...whenFields(
								{ startsAt: r.startsAt, endsAt: r.endsAt, allDay: r.allDay },
								timezone,
							),
							showInApp: r.showInApp,
							guestsAllowed: r.guestsAllowed,
							featured: r.featured,
						}}
					/>
				</section>
			)}
		</>
	);
}
