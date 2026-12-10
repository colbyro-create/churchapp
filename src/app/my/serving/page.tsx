// Congregation app — Serving: everywhere you're scheduled, with Accept /
// Decline. Signing up for serve teams comes later.

import { HandHeart } from "lucide-react";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { AssignmentList } from "@/modules/congregation/components/assignment-list";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Serving" };

export default async function MyServingPage() {
	const user = await getCurrentUser();
	const rows = await listMyAssignments(user);
	const needsReply = rows.filter((r) => r.status === "unconfirmed").length;
	return (
		<main className="flex flex-col gap-5">
			<header>
				<h2 className="font-extrabold font-heading text-2xl">
					Where you&rsquo;re serving
				</h2>
				<p className="text-muted-foreground text-sm">
					{needsReply
						? `${needsReply} ${needsReply === 1 ? "needs" : "need"} your reply.`
						: "Thank you for serving!"}
				</p>
			</header>
			{rows.length ? (
				<section className="rounded-3xl border border-border bg-card p-4">
					<AssignmentList rows={rows} />
				</section>
			) : (
				<div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-12 text-center">
					<HandHeart className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-bold font-heading">Nothing scheduled yet</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						When a team leader schedules you, it shows up here so you can accept
						or decline. Want to serve? Let the church office know.
					</p>
				</div>
			)}
		</main>
	);
}
