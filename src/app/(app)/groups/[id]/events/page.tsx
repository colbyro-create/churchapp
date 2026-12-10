// Group → Events (leader app, docs/07 § 39). Only the group sees these;
// they never go on the church calendar.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { EventForm } from "@/modules/groups/components/event-forms";
import {
	AddMeetingsForm,
	EventList,
} from "@/modules/groups/components/event-views";
import { newEventValues } from "@/modules/groups/components/new-event-values";
import { listGroupEvents } from "@/modules/groups/event-queries";
import { churchTodayKey, loadLeaderGroup } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group events" };
export const dynamic = "force-dynamic";

export default async function GroupEventsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const { id } = await params;
	const { msg } = await searchParams;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const events = await listGroupEvents(user, id);
	if (!events) notFound();
	const { timezone } = await getChurchPlace();
	const base = `/groups/${g.id}`;
	return (
		<div className="flex flex-col gap-5">
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			{events.canLead ? (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
					<h2 className="font-bold font-heading">Plan meetings</h2>
					{g.meetsEvery ? (
						<AddMeetingsForm
							groupId={g.id}
							app="groups"
							scheduleText={g.scheduleText}
						/>
					) : (
						<p className="text-muted-foreground text-sm">
							Set the meeting schedule in Settings to add several meetings at
							once.
						</p>
					)}
					<details>
						<summary className="cursor-pointer font-semibold text-sm">
							New event
						</summary>
						<div className="pt-4">
							<EventForm
								groupId={g.id}
								app="groups"
								v={newEventValues(g, await churchTodayKey())}
							/>
						</div>
					</details>
				</section>
			) : null}
			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-5">
				<h2 className="font-bold font-heading">Upcoming</h2>
				<EventList events={events.upcoming} base={base} timezone={timezone} />
			</section>
			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-5">
				<h2 className="font-bold font-heading">Past</h2>
				<EventList events={events.past} base={base} timezone={timezone} past />
			</section>
		</div>
	);
}
