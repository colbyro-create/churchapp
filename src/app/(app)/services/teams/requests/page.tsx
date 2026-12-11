// Requests to join a serve team (docs/07 § 61): adults ask in the members
// app; anyone who schedules (serviceplan.assign) approves or declines.
import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { decideServeRequestFormAction } from "@/modules/scheduling/requests-actions";
import { listPendingServeRequests } from "@/modules/scheduling/requests-queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Requests to join" };

const dateFmt = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	timeZone: "America/Chicago",
});

export default async function ServeRequestsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.assign")) notFound();
	const { msg, done } = await searchParams;
	const rows = await listPendingServeRequests(user);
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/services/teams"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Serve teams
			</Link>
			<div>
				<h1 className="font-extrabold font-heading text-2xl tracking-tight">
					Requests to join
				</h1>
				<p className="text-muted-foreground text-sm">
					People who asked to serve in the members app. Approving adds them to
					that position's roster, so they're listed first when you schedule.
					Either way, we tell them.
				</p>
			</div>
			<Done msg={done} />
			<Msg msg={msg} />
			{rows.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed p-8 text-center text-muted-foreground text-sm">
					<Inbox className="size-6" aria-hidden="true" />
					No one is waiting right now.
				</div>
			) : (
				<ul className="flex flex-col gap-3">
					{rows.map((r) => (
						<li
							key={r.id}
							className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4"
						>
							<div className="flex flex-wrap items-baseline justify-between gap-2">
								<Link
									href={`/people/${r.personId}`}
									className="break-words font-semibold hover:underline"
								>
									{r.personName}
								</Link>
								<span className="text-muted-foreground text-xs">
									Asked {dateFmt.format(r.createdAt)}
								</span>
							</div>
							<p className="text-sm">
								Wants to serve as{" "}
								<span className="font-medium">{r.positionName}</span> on{" "}
								<Link
									href={`/services/teams/${r.teamId}`}
									className="font-medium hover:underline"
								>
									{r.teamName}
								</Link>
							</p>
							{r.note ? (
								<p className="whitespace-pre-wrap break-words rounded-2xl bg-muted/60 p-3 text-sm">
									“{r.note}”
								</p>
							) : null}
							<p className="text-muted-foreground text-xs">
								{r.alreadyOn.length
									? `Already serves: ${r.alreadyOn.join(", ")}`
									: "Not on any team yet"}
								{r.email ? ` · ${r.email}` : ""}
							</p>
							<div className="flex flex-wrap gap-2">
								<form action={decideServeRequestFormAction}>
									<input type="hidden" name="id" value={r.id} />
									<input type="hidden" name="approve" value="1" />
									<input
										type="hidden"
										name="back"
										value="/services/teams/requests"
									/>
									<Button type="submit">Approve</Button>
								</form>
								<form action={decideServeRequestFormAction}>
									<input type="hidden" name="id" value={r.id} />
									<input type="hidden" name="approve" value="0" />
									<input
										type="hidden"
										name="back"
										value="/services/teams/requests"
									/>
									<Button type="submit" variant="outline">
										Decline
									</Button>
								</form>
							</div>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
