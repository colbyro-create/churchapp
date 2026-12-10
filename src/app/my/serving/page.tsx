// Congregation app — Serving: everywhere you're scheduled, with Accept /
// Decline, who's serving with you, your blockout dates (docs/07 § 47) and
// open spots on your teams (docs/07 § 48).

import { CalendarOff, ChevronRight, HandHeart } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { AssignmentList } from "@/modules/congregation/components/assignment-list";
import { openSpotsFor } from "@/modules/scheduling/coverage";
import { listMyBlockouts } from "@/modules/scheduling/queries";
import { rangeText } from "@/modules/scheduling/rules";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Serving" };

export default async function MyServingPage() {
	const user = await getCurrentUser();
	const [rows, blockouts, open] = await Promise.all([
		listMyAssignments(user),
		listMyBlockouts(user),
		user.personId ? openSpotsFor(user.personId) : Promise.resolve([]),
	]);
	const needsReply = rows.filter((r) => r.status === "unconfirmed").length;
	return (
		<main className="flex flex-col gap-5">
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Serving
				</h1>
				<p className="text-muted-foreground text-sm">
					{needsReply
						? `${needsReply} ${needsReply === 1 ? "needs" : "need"} your reply.`
						: "Where you're scheduled. Thank you for serving!"}
				</p>
			</header>
			{rows.length ? (
				<section className="hc-card p-4">
					<AssignmentList rows={rows} />
				</section>
			) : (
				<div className="hc-card flex flex-col items-center gap-3 px-6 py-12 text-center">
					<HandHeart className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-bold font-heading">Nothing scheduled yet</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						When a team leader schedules you, it shows up here so you can accept
						or decline. Want to serve? Let the church office know.
					</p>
				</div>
			)}
			{open.length ? (
				<Link
					href="/my/serving/open"
					className="hc-card flex items-center gap-3 border-hc-teal/40 p-4"
				>
					<HandHeart className="size-5 text-hc-teal" aria-hidden="true" />
					<span className="min-w-0 flex-1">
						<span className="block font-semibold">
							{open.length} open {open.length === 1 ? "spot" : "spots"} on your
							teams
						</span>
						<span className="block truncate text-muted-foreground text-sm">
							Can you help? Tap to see and sign up.
						</span>
					</span>
					<ChevronRight
						className="size-4 text-muted-foreground"
						aria-hidden="true"
					/>
				</Link>
			) : null}
			{user.personId ? (
				<Link
					href="/my/serving/blockouts"
					className="hc-card flex items-center gap-3 p-4"
				>
					<CalendarOff className="size-5 text-hc-teal" aria-hidden="true" />
					<span className="min-w-0 flex-1">
						<span className="block font-semibold">Dates I can't serve</span>
						<span className="block truncate text-muted-foreground text-sm">
							{blockouts.length
								? blockouts.map(rangeText).join(", ")
								: "Going out of town? Let your team leaders know."}
						</span>
					</span>
					<ChevronRight
						className="size-4 text-muted-foreground"
						aria-hidden="true"
					/>
				</Link>
			) : null}
		</main>
	);
}
