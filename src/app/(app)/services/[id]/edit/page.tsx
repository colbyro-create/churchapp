import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { listCampuses } from "@/modules/campuses/queries";
import { updateServiceFormAction } from "@/modules/service-planning/actions";
import {
	getPlanHeader,
	listServiceTypes,
} from "@/modules/service-planning/plans-queries";
import { getServicePlan } from "@/modules/service-planning/queries";
import { getPlanSeries } from "@/modules/service-planning/series-queries";

export const dynamic = "force-dynamic";

export default async function EditServicePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.update")) {
		redirect(`/services/${id}`);
	}

	const plan = await getServicePlan(user, id);
	if (!plan) notFound();

	const [allCampuses, types, header] = await Promise.all([
		listCampuses(user),
		listServiceTypes(user, { includeArchived: true }),
		getPlanHeader(plan.id),
	]);
	const series = await getPlanSeries(plan.id);
	const campuses = allCampuses.filter(
		(c) => c.isActive || c.id === plan.event.campus.id,
	);
	const tz = plan.event.campus.timezone;

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-6">
			<div>
				<Link
					href={`/services/${plan.id}`}
					className="text-muted-foreground text-sm hover:underline"
				>
					← {plan.title}
				</Link>
				<h1 className="mt-2 font-semibold text-2xl tracking-tight">
					Edit service
				</h1>
				<p className="text-muted-foreground text-xs">
					Times are Central (Angleton).
				</p>
			</div>

			<form
				action={updateServiceFormAction}
				className="flex max-w-md flex-col gap-4"
			>
				<input type="hidden" name="id" value={plan.id} />

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-name" className="font-medium text-sm">
						Service name
					</label>
					<Input id="svc-name" name="name" defaultValue={plan.title} required />
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-type" className="font-medium text-sm">
						Service type
					</label>
					<select
						id="svc-type"
						name="serviceTypeId"
						defaultValue={header?.serviceType?.id ?? ""}
						className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs"
					>
						<option value="">None</option>
						{types
							.filter((t) => t.isActive || t.id === header?.serviceType?.id)
							.map((t) => (
								<option key={t.id} value={t.id}>
									{t.name}
								</option>
							))}
					</select>
				</div>

				{series.seriesId ? (
					<p className="rounded-xl bg-muted p-3 text-sm">
						Series: <span className="font-medium">{series.seriesTitle}</span>.
						Change it under “Series & topic” on the plan page.
					</p>
				) : (
					<div className="flex flex-col gap-1">
						<label htmlFor="svc-series" className="font-medium text-sm">
							Series (optional)
						</label>
						<Input
							id="svc-series"
							name="seriesTitle"
							maxLength={120}
							defaultValue={header?.seriesTitle ?? ""}
							placeholder="The Table"
						/>
					</div>
				)}

				{/* One location: the campus picker only appears if a second
				    campus is ever added (docs/07 — keep campus_id, hide pickers). */}
				{campuses.length <= 1 ? (
					<input type="hidden" name="campusId" value={plan.event.campus.id} />
				) : (
					<div className="flex flex-col gap-1">
						<label htmlFor="svc-campus" className="font-medium text-sm">
							Campus
						</label>
						<select
							id="svc-campus"
							name="campusId"
							required
							defaultValue={plan.event.campus.id}
							className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
						>
							{campuses.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name} ({c.timezone}){!c.isActive ? " — inactive" : ""}
								</option>
							))}
						</select>
					</div>
				)}

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-startsAt" className="font-medium text-sm">
						Start
					</label>
					<Input
						id="svc-startsAt"
						name="startsAt"
						type="datetime-local"
						required
						defaultValue={formatInCampusTz(
							plan.event.startsAt,
							tz,
							"inputDatetimeLocal",
						)}
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-endsAt" className="font-medium text-sm">
						End (optional)
					</label>
					<Input
						id="svc-endsAt"
						name="endsAt"
						type="datetime-local"
						defaultValue={
							plan.event.endsAt
								? formatInCampusTz(plan.event.endsAt, tz, "inputDatetimeLocal")
								: ""
						}
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-location" className="font-medium text-sm">
						Location
					</label>
					<Input
						id="svc-location"
						name="location"
						defaultValue={plan.event.location ?? ""}
					/>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-status" className="font-medium text-sm">
						Status
					</label>
					<select
						id="svc-status"
						name="status"
						required
						defaultValue={plan.status}
						className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
					>
						<option value="draft">Draft</option>
						<option value="scheduled">Scheduled</option>
						<option value="completed">Completed</option>
					</select>
				</div>

				<div className="flex flex-col gap-1">
					<label htmlFor="svc-notes" className="font-medium text-sm">
						Notes
					</label>
					<textarea
						id="svc-notes"
						name="notes"
						rows={4}
						defaultValue={plan.notes ?? ""}
						className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
					/>
				</div>

				<div className="flex gap-2">
					<Button type="submit">Save</Button>
					<Button type="button" variant="outline" asChild>
						<Link href={`/services/${plan.id}`}>Cancel</Link>
					</Button>
				</div>
			</form>
		</main>
	);
}
