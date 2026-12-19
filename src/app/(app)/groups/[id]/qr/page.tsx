// Group → Invite (leader app, docs/07 §§ 45, 111): link + QR code for a
// poster, a slide or a text. It opens the group in the members app.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { loadLeaderGroup } from "@/modules/groups/queries";
import { InviteSection } from "@/modules/invites/components/invite-section";

export const metadata: Metadata = { title: "Invite to a group" };
export const dynamic = "force-dynamic";

export default async function GroupInvitePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g?.canLead) notFound();
	return (
		<InviteSection
			kind="group"
			id={g.id}
			title={g.name}
			detail={g.scheduleText}
			note="It opens this group in the members app, where people join or ask to join. First-time guests type their name and get a Visitor record."
			blocked={
				g.visibility === "private"
					? "This group is Private, so it can't be shared. Change who can see it under Settings."
					: null
			}
		/>
	);
}
