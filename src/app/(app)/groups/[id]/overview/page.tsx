// Group → Overview (leader app): how the group is doing at a glance.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getGroupOverview } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group overview" };
export const dynamic = "force-dynamic";

function Stat({ label, value }: { label: string; value: number | string }) {
	return (
		<div className="rounded-3xl border border-border bg-card p-4">
			<p className="font-extrabold font-heading text-3xl">{value}</p>
			<p className="text-muted-foreground text-sm">{label}</p>
		</div>
	);
}

export default async function GroupOverviewPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const o = await getGroupOverview(user, id);
	if (!o) notFound();
	return (
		<div className="flex flex-col gap-4">
			<h2 className="font-extrabold font-heading text-xl">Overview</h2>
			<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
				<Stat label="Members" value={o.members} />
				<Stat label="Leaders" value={o.leaders} />
				<Stat label="Asking to join" value={o.asking} />
				<Stat label="Joined in the last 30 days" value={o.joined30} />
				<Stat label="Joined in the last 90 days" value={o.joined90} />
				<Stat label="Left in the last 90 days" value={o.left90} />
				{o.children !== null ? (
					<Stat label="Children (18 and under)" value={o.children} />
				) : null}
			</div>
			<section className="rounded-3xl border border-border bg-card p-4">
				<h3 className="mb-2 font-bold font-heading">Newest members</h3>
				{o.recent.length === 0 ? (
					<p className="text-muted-foreground text-sm">No one yet.</p>
				) : (
					<ul className="flex flex-col divide-y divide-border text-sm">
						{o.recent.map((r) => (
							<li
								key={`${r.name}-${r.joinedAt.toISOString()}`}
								className="flex justify-between gap-3 py-2"
							>
								<span>{r.name}</span>
								<span className="text-muted-foreground">
									{r.joinedAt.toLocaleDateString("en-US", {
										month: "short",
										day: "numeric",
										year: "numeric",
									})}
								</span>
							</li>
						))}
					</ul>
				)}
			</section>
			<p className="text-muted-foreground text-xs">
				Attendance reports arrive with group events.
			</p>
		</div>
	);
}
