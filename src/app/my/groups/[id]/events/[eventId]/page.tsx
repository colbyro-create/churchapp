import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	EventDetailView,
	whenText,
} from "@/modules/groups/components/event-views";
import { getGroupEvent } from "@/modules/groups/event-queries";
import { InviteButton } from "@/modules/invites/components/invite-button";
import { memberInvite } from "@/modules/invites/links";
import { INVITE_KICKER } from "@/modules/invites/rules";

export const metadata: Metadata = { title: "Group event" };
export const dynamic = "force-dynamic";

export default async function MyGroupEventPage({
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
	if (!e || e.groupId !== id) notFound();
	const now = new Date();
	// Shareable group, still to come: invite a friend (docs/07 § 112).
	const invite =
		e.shareable && !e.canceled && e.endsAt > now
			? await memberInvite("groupevent", e.id)
			: null;
	return (
		<main>
			<EventDetailView
				e={e}
				app="my"
				now={now}
				msg={msg}
				invite={
					invite ? (
						<InviteButton
							{...invite}
							title={e.name}
							kicker={INVITE_KICKER.groupevent}
							detail={whenText(e.startsAt, e.endsAt, e.timezone)}
							label="Invite a friend"
						/>
					) : null
				}
			/>
		</main>
	);
}
