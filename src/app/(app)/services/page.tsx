import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { listServicePlans } from "@/modules/service-planning/queries";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<"draft" | "scheduled" | "completed", string> = {
	draft: "Draft",
	scheduled: "Scheduled",
	completed: "Completed",
};

export default async function ServicesListPage() {
	const user = await getCurrentUser();
	const plans = await listServicePlans(user);

	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-6">
			<div className="flex items-center gap-6">
				<Link
					href="/browse"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Browse
				</Link>
				<div className="ml-auto flex gap-2">
					{can(user, "serviceplan.assign") ? (
						<Button asChild size="sm" variant="outline">
							<Link href="/services/schedule">Schedule</Link>
						</Button>
					) : null}
					{can(user, "team.manage") || can(user, "serviceplan.assign") ? (
						<Button asChild size="sm" variant="outline">
							<Link href="/services/teams">Serve teams</Link>
						</Button>
					) : null}
					{can(user, "serviceplan.create") && (
						<Button asChild size="sm">
							<Link href="/services/new">New service</Link>
						</Button>
					)}
				</div>
			</div>

			{plans.length === 0 ? (
				<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
					No upcoming services. Create one to get started.
				</p>
			) : (
				<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{plans.map((plan) => (
						<li key={plan.id}>
							<Link
								href={`/services/${plan.id}`}
								className="flex items-center gap-4 px-4 py-3 hover:bg-muted/50"
							>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium">{plan.title}</p>
									<p className="text-muted-foreground text-sm">
										{formatInCampusTz(
											plan.event.startsAt,
											plan.event.campus.timezone,
											"datetime",
										)}
									</p>
									<p className="text-muted-foreground text-xs">
										{plan.itemCount} items · {plan.assignmentCount} on the team
									</p>
								</div>
								<span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 font-medium text-xs">
									{STATUS_LABEL[plan.status]}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
