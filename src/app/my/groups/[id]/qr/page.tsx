// Invite to a group, for its own leaders (members app, docs/07 §§ 45, 111).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getGroupForMember } from "@/modules/groups/queries";
import { InviteCard } from "@/modules/invites/components/invite-card";
import { getInvite } from "@/modules/invites/links";
import { INVITE_KICKER } from "@/modules/invites/rules";

export const metadata: Metadata = { title: "Invite to a group" };
export const dynamic = "force-dynamic";

export default async function MyGroupInvitePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await getGroupForMember(user, id);
	if (!g?.canLead || g.visibility === "private") notFound();
	const { code: _c, ...inv } = await getInvite("group", g.id);
	return (
		<main className="flex flex-col gap-6">
			<BackLink href={`/my/groups/${g.id}`}>{g.name}</BackLink>
			<header>
				<h1 className="font-extrabold font-heading text-3xl">Invite</h1>
				<p className="text-muted-foreground text-sm">
					Show it at church, print the poster or send the link. People scan it
					with their phone&apos;s camera to join (or ask to join) {g.name}.
				</p>
			</header>
			<section className="hc-card p-5">
				<InviteCard
					{...inv}
					title={g.name}
					kicker={INVITE_KICKER.group}
					detail={g.scheduleText}
				/>
			</section>
		</main>
	);
}
