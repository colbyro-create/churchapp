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
		<main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 p-8">
			<div className="flex items-baseline gap-6">
				<Link
					href="/"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Home
				</Link>
				<h1 className="font-semibold text-2xl tracking-tight">Services</h1>
				{can(user, "serviceplan.create") && (
					<div className="ml-auto">
						<Button asChild size="sm">
							<Link href="/services/new">New service</Link>
						</Button>
					</div>
				)}
			</div>

			{plans.length === 0 ? (
				<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
					No upcoming services. Create one to get started.
				</p>
			) : (
				<table className="w-full border-collapse text-sm">
					<thead>
						<tr className="border-b text-left text-muted-foreground text-xs uppercase tracking-wide">
							<th className="py-2 pr-4 font-medium">When</th>
							<th className="py-2 pr-4 font-medium">Service</th>
							<th className="py-2 pr-4 font-medium">Campus</th>
							<th className="py-2 pr-4 font-medium">Status</th>
							<th className="py-2 pr-4 font-medium">Items · Team</th>
						</tr>
					</thead>
					<tbody>
						{plans.map((plan) => (
							<tr key={plan.id} className="border-b last:border-b-0">
								<td className="py-3 pr-4 font-medium">
									<Link
										href={`/services/${plan.id}`}
										className="hover:underline"
									>
										{formatInCampusTz(
											plan.event.startsAt,
											plan.event.campus.timezone,
											"datetime",
										)}
									</Link>
								</td>
								<td className="py-3 pr-4">{plan.title}</td>
								<td className="py-3 pr-4 text-muted-foreground">
									{plan.event.campus.name}
								</td>
								<td className="py-3 pr-4">
									<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
										{STATUS_LABEL[plan.status]}
									</span>
								</td>
								<td className="py-3 pr-4 text-muted-foreground text-xs">
									{plan.itemCount} items · {plan.assignmentCount} assignments
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</main>
	);
}
