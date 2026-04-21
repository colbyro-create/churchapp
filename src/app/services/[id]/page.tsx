import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { DeleteServiceButton } from "@/modules/service-planning/components/delete-service-button";
import { getServicePlan } from "@/modules/service-planning/queries";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<"draft" | "scheduled" | "completed", string> = {
	draft: "Draft",
	scheduled: "Scheduled",
	completed: "Completed",
};

export default async function ServicePlanDetailPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const plan = await getServicePlan(user, id);
	if (!plan) notFound();

	const canEdit = can(user, "serviceplan.update");
	const canDelete = can(user, "serviceplan.delete");
	const tz = plan.event.campus.timezone;

	return (
		<main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-8">
			<div className="flex items-baseline gap-6">
				<Link
					href="/services"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Services
				</Link>
				<h1 className="font-semibold text-2xl tracking-tight">{plan.title}</h1>
				<div className="ml-auto flex gap-2">
					{canEdit && (
						<Button asChild size="sm" variant="outline">
							<Link href={`/services/${plan.id}/edit`}>Edit</Link>
						</Button>
					)}
					{canDelete && <DeleteServiceButton id={plan.id} label={plan.title} />}
				</div>
			</div>

			<dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm shadow-sm">
				<dt className="text-muted-foreground">When</dt>
				<dd>{formatInCampusTz(plan.event.startsAt, tz, "long")}</dd>

				<dt className="text-muted-foreground">Ends</dt>
				<dd>
					{plan.event.endsAt ? (
						formatInCampusTz(plan.event.endsAt, tz, "time")
					) : (
						<span className="text-muted-foreground">—</span>
					)}
				</dd>

				<dt className="text-muted-foreground">Campus</dt>
				<dd>{plan.event.campus.name}</dd>

				<dt className="text-muted-foreground">Location</dt>
				<dd>
					{plan.event.location ?? (
						<span className="text-muted-foreground">—</span>
					)}
				</dd>

				<dt className="text-muted-foreground">Status</dt>
				<dd>
					<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
						{STATUS_LABEL[plan.status]}
					</span>
				</dd>

				{plan.notes ? (
					<>
						<dt className="text-muted-foreground">Notes</dt>
						<dd className="whitespace-pre-wrap">{plan.notes}</dd>
					</>
				) : null}
			</dl>

			<section className="flex flex-col gap-2">
				<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
					Order of service · {plan.itemCount}{" "}
					{plan.itemCount === 1 ? "item" : "items"}
				</h2>
				<div className="rounded-lg border border-dashed bg-card/50 p-6 text-center text-muted-foreground text-sm">
					Order-of-service UI ships in Phase 5.
				</div>
			</section>

			<section className="flex flex-col gap-2">
				<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
					Team · {plan.assignmentCount}{" "}
					{plan.assignmentCount === 1 ? "assignment" : "assignments"}
				</h2>
				<div className="rounded-lg border border-dashed bg-card/50 p-6 text-center text-muted-foreground text-sm">
					Assignments UI ships in Phase 6.
				</div>
			</section>
		</main>
	);
}
