// Congregation app — a group's files and links (docs/07 § 41). Group
// leaders add and change them here too.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { AddResource } from "@/modules/groups/components/resource-forms";
import { ResourceList } from "@/modules/groups/components/resource-views";
import { getGroupForMember } from "@/modules/groups/queries";
import { listGroupResources } from "@/modules/groups/resource-queries";

export const metadata: Metadata = { title: "Group resources" };
export const dynamic = "force-dynamic";

export default async function MyGroupResourcesPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await getGroupForMember(user, id);
	if (!g) notFound();
	const res = await listGroupResources(user, id);
	if (!res) notFound();
	return (
		<main className="flex flex-col gap-6">
			<Link
				href={`/my/groups/${g.id}`}
				className="font-semibold text-hc-teal-dark text-sm hover:underline"
			>
				← {g.name}
			</Link>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Resources
			</h1>
			{res.canLead ? (
				<section className="hc-card flex flex-col gap-3 p-5">
					<h2 className="font-extrabold font-heading text-lg">
						Add a resource
					</h2>
					<AddResource groupId={g.id} storageOn={res.storageOn} />
				</section>
			) : null}
			<section className="hc-card flex flex-col gap-2 p-5">
				<ResourceList items={res.items} groupId={g.id} canLead={res.canLead} />
			</section>
		</main>
	);
}
