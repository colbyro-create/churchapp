// Group → QR code (leader app, docs/07 § 45): print it, put it on a slide
// or in the bulletin. Scanning opens the group in the members app.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { GroupQrCode } from "@/modules/groups/components/group-qr";
import { groupQr } from "@/modules/groups/qr";
import { loadLeaderGroup } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group QR code" };
export const dynamic = "force-dynamic";

export default async function GroupQrPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g?.canLead) notFound();
	return (
		<section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5">
			<div>
				<h2 className="font-extrabold font-heading text-lg">QR code</h2>
				<p className="text-muted-foreground text-sm">
					Put it on a poster, a slide or the bulletin. Scanning it opens this
					group in the members app, where people join or ask to join. First-time
					guests type their name and get a Visitor record.
				</p>
			</div>
			{g.visibility === "private" ? (
				<p className="text-sm">
					This group is private, so people can&apos;t join from a QR code.
					Change who can see it under Settings → Availability.
				</p>
			) : (
				<GroupQrCode
					{...(await groupQr(g.id))}
					groupName={g.name}
					scheduleText={g.scheduleText}
				/>
			)}
		</section>
	);
}
