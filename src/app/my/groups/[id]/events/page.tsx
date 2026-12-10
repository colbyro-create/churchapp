// Congregation app — a group's events (docs/07 § 39). Group leaders plan
// meetings here too (members who lead a group only use this app).

import type { Metadata } from "next";
import Link from "next/link";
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
import { churchTodayKey, getGroupForMember } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group events" };
export const dynamic = "force-dynamic";

export default async function MyGroupEventsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const { id } = await params;
	const { msg } = await searchParams;
	const user = await getCurrentUser();
	const g = await getGroupForMember(user, id);
	if (!g) notFound();
	const events = await listGroupEvents(user, id);
	if (!events) notFound();
	const { timezone } = await getChurchPlace();
	const base = `/my/groups/${g.id}`;
	return (
		<main className="flex flex-col gap-6">
			<Link
				href={base}
				className="font-semibold text-hc-teal-dark text-sm hover:underline"
			>
				← {g.name}
			</Link>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Events
			</h1>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			{events.canLead ? (
				<section className="hc-card flex flex-col gap-3 p-5">
					<h2 className="font-extrabold font-heading text-lg">Plan meetings</h2>
					{g.meetsEvery ? (
						<AddMeetingsForm
							groupId={g.id}
							app="my"
							scheduleText={g.scheduleText}
						/>
					) : null}
					<details>
						<summary className="cursor-pointer font-semibold text-sm">
							New event
						</summary>
						<div className="pt-4">
							<EventForm
								groupId={g.id}
								app="my"
								v={newEventValues(g, await churchTodayKey())}
							/>
						</div>
					</details>
				</section>
			) : null}
			<section className="hc-card flex flex-col gap-2 p-5">
				<h2 className="font-extrabold font-heading text-lg">Coming up</h2>
				<EventList events={events.upcoming} base={base} timezone={timezone} />
			</section>
			{events.canLead ? (
				<section className="hc-card flex flex-col gap-2 p-5">
					<h2 className="font-extrabold font-heading text-lg">Past</h2>
					<EventList
						events={events.past}
						base={base}
						timezone={timezone}
						past
					/>
				</section>
			) : null}
		</main>
	);
}
