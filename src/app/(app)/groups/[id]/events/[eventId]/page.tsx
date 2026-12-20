import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { GroupEventConnections } from "@/modules/groups/components/event-connections";
import {
	EventDetailView,
	whenText,
} from "@/modules/groups/components/event-views";
import { getGroupEvent } from "@/modules/groups/event-queries";
import { InviteSection } from "@/modules/invites/components/invite-section";

export const metadata: Metadata = { title: "Group event" };
export const dynamic = "force-dynamic";

export default async function GroupEventPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string; eventId: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const { id, eventId } = await params;
	const { msg } = await searchParams;
	const user = await getCurrentUser();
	const e = await getGroupEvent(user, eventId);
	if (!e || e.groupId !== id || e.outsider) notFound();
	const now = new Date();
	const over = e.endsAt <= now;
	// Docs/07 § 112: same as any church event — connections + a share link.
	const sections = e.canLead ? (
		<>
			<GroupEventConnections user={user} eventId={e.id} />
			<InviteSection
				kind="groupevent"
				id={e.id}
				title={e.name}
				detail={whenText(e.startsAt, e.endsAt, e.timezone)}
				note="Anyone with this link can see the event and say they're coming — no need to be in the group. Guests type their name and email."
				blocked={
					!e.shareable
						? "This group is Private, so its events can't be shared. Change the group to Link only or Public in its Settings to share."
						: e.canceled
							? "This event was canceled."
							: over
								? "This event is over."
								: null
				}
			/>
		</>
	) : null;
	return (
		<EventDetailView
			e={e}
			app="groups"
			now={now}
			msg={msg}
			connections={sections}
		/>
	);
}
