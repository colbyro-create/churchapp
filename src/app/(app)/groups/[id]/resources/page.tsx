// Group → Resources (leader app, docs/07 § 41): files and links for the
// group. Only the group sees these; "Leaders only" items only its leaders.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { AddResource } from "@/modules/groups/components/resource-forms";
import { ResourceList } from "@/modules/groups/components/resource-views";
import { loadLeaderGroup } from "@/modules/groups/queries";
import { listGroupResources } from "@/modules/groups/resource-queries";

export const metadata: Metadata = { title: "Group resources" };
export const dynamic = "force-dynamic";

const card = "flex flex-col gap-3 rounded-3xl border border-border bg-card p-5";

export default async function GroupResourcesPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const res = await listGroupResources(user, id);
	if (!res) notFound();
	return (
		<div className="flex flex-col gap-5">
			{res.canLead ? (
				<section className={card}>
					<h2 className="font-extrabold font-heading text-lg">
						Add a resource
					</h2>
					<AddResource groupId={g.id} storageOn={res.storageOn} />
				</section>
			) : null}
			<section className={card}>
				<h2 className="font-extrabold font-heading text-lg">Resources</h2>
				<ResourceList items={res.items} groupId={g.id} canLead={res.canLead} />
			</section>
		</div>
	);
}
