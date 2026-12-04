import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { formatDuration, sumDurations } from "@/lib/date/format-duration";
import { listPeople } from "@/modules/people/queries";
import {
	assignPersonFormAction,
	respondToAssignmentFormAction,
	unassignPersonFormAction,
} from "@/modules/service-planning/assignments/actions";
import { DeleteServiceButton } from "@/modules/service-planning/components/delete-service-button";
import {
	addPlanItemFormAction,
	reorderPlanItemFormAction,
} from "@/modules/service-planning/items/actions";
import { RemovePlanItemButton } from "@/modules/service-planning/items/components/remove-plan-item-button";
import type {
	PlanAssignmentRow,
	PlanItemRow,
} from "@/modules/service-planning/queries";
import {
	getServicePlan,
	listActiveTeamPositions,
} from "@/modules/service-planning/queries";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<"draft" | "scheduled" | "completed", string> = {
	draft: "Draft",
	scheduled: "Scheduled",
	completed: "Completed",
};

const ITEM_TYPE_LABEL: Record<PlanItemRow["itemType"], string> = {
	song: "Song",
	scripture: "Scripture",
	segment: "Segment",
	note: "Note",
	announcement: "Announcement",
};

const ASSIGNMENT_STATUS_LABEL: Record<PlanAssignmentRow["status"], string> = {
	unconfirmed: "Unconfirmed",
	confirmed: "Confirmed",
	declined: "Declined",
};

const ASSIGNMENT_STATUS_CLASS: Record<PlanAssignmentRow["status"], string> = {
	unconfirmed: "bg-muted text-muted-foreground",
	confirmed:
		"bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
	declined: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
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
	const canAssign = can(user, "serviceplan.assign");
	const tz = plan.event.campus.timezone;
	const totalRuntime = sumDurations(plan.items);

	// Load the assign-form data only when the current user can assign; spares
	// the DB round-trips for members who can only view.
	const [teamPositions, people] = canAssign
		? await Promise.all([listActiveTeamPositions(user), listPeople(user)])
		: [[], []];

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-6">
			<div className="flex flex-col gap-2">
				<Link
					href="/services"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Services
				</Link>
				<div className="flex flex-wrap items-center gap-3">
					<h1 className="font-heading font-extrabold text-2xl tracking-tight">
						{plan.title}
					</h1>
					<div className="ml-auto flex gap-2">
						{canEdit && (
							<Button asChild size="sm" variant="outline">
								<Link href={`/services/${plan.id}/edit`}>Edit</Link>
							</Button>
						)}
						{canDelete && (
							<DeleteServiceButton id={plan.id} label={plan.title} />
						)}
					</div>
				</div>
			</div>

			<dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-2xl border bg-card p-4 text-sm">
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

			<section className="flex flex-col gap-3">
				<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
					<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
						Order of service · {plan.items.length}{" "}
						{plan.items.length === 1 ? "item" : "items"}
					</h2>
					<span className="text-muted-foreground text-xs">
						Total runtime: {formatDuration(totalRuntime)}
					</span>
				</div>

				{plan.items.length === 0 ? (
					<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
						No items yet. Add one below.
					</p>
				) : (
					<ol className="flex flex-col gap-1 rounded-2xl border bg-card p-2 text-sm">
						{plan.items.map((item, idx) => (
							<li
								key={item.id}
								className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-muted/50"
							>
								<span className="w-6 text-center font-mono text-muted-foreground text-xs">
									{idx + 1}
								</span>
								<span className="hidden w-24 shrink-0 rounded bg-muted px-1.5 py-0.5 text-center font-mono text-xs sm:inline-block">
									{ITEM_TYPE_LABEL[item.itemType]}
								</span>
								<div className="flex min-w-0 flex-1 flex-col">
									<span className="truncate font-medium">{item.title}</span>
									<span className="text-muted-foreground text-xs sm:hidden">
										{ITEM_TYPE_LABEL[item.itemType]}
									</span>
									{item.refScripture ? (
										<span className="truncate text-muted-foreground text-xs">
											{item.refScripture}
										</span>
									) : null}
									{item.notes ? (
										<span className="truncate text-muted-foreground text-xs">
											{item.notes}
										</span>
									) : null}
								</div>
								<span className="shrink-0 text-muted-foreground text-xs tabular-nums">
									{item.durationSeconds !== null
										? formatDuration(item.durationSeconds)
										: "—"}
								</span>
								{canEdit && (
									<div className="flex shrink-0 items-center gap-0.5">
										<form action={reorderPlanItemFormAction}>
											<input type="hidden" name="id" value={item.id} />
											<input type="hidden" name="planId" value={plan.id} />
											<input type="hidden" name="direction" value="up" />
											<Button
												type="submit"
												variant="ghost"
												size="sm"
												disabled={idx === 0}
												aria-label="Move up"
											>
												↑
											</Button>
										</form>
										<form action={reorderPlanItemFormAction}>
											<input type="hidden" name="id" value={item.id} />
											<input type="hidden" name="planId" value={plan.id} />
											<input type="hidden" name="direction" value="down" />
											<Button
												type="submit"
												variant="ghost"
												size="sm"
												disabled={idx === plan.items.length - 1}
												aria-label="Move down"
											>
												↓
											</Button>
										</form>
										<Button
											asChild
											variant="ghost"
											size="sm"
											aria-label="Edit item"
										>
											<Link href={`/services/${plan.id}/items/${item.id}/edit`}>
												Edit
											</Link>
										</Button>
										<RemovePlanItemButton
											id={item.id}
											planId={plan.id}
											label={item.title}
										/>
									</div>
								)}
							</li>
						))}
					</ol>
				)}

				{canEdit && (
					<form
						action={addPlanItemFormAction}
						className="flex flex-col gap-3 rounded-lg border border-dashed bg-card/30 p-4 text-sm"
					>
						<p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
							Add item
						</p>
						<input type="hidden" name="planId" value={plan.id} />
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-[9rem_1fr_6rem]">
							<select
								name="itemType"
								required
								defaultValue="song"
								className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
								aria-label="Item type"
							>
								<option value="song">Song</option>
								<option value="scripture">Scripture</option>
								<option value="segment">Segment</option>
								<option value="note">Note</option>
								<option value="announcement">Announcement</option>
							</select>
							<Input name="title" required placeholder="Title" />
							<Input
								name="durationSeconds"
								type="number"
								min={0}
								step={10}
								placeholder="Secs"
								aria-label="Duration in seconds"
							/>
						</div>
						<Input
							name="refScripture"
							placeholder="Scripture reference (optional, e.g. John 1:1-14)"
						/>
						<Input name="notes" placeholder="Notes (optional)" />
						<div>
							<Button type="submit" size="sm">
								Add item
							</Button>
						</div>
					</form>
				)}
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
					Team · {plan.assignments.length}{" "}
					{plan.assignments.length === 1 ? "assignment" : "assignments"}
				</h2>

				{plan.assignments.length === 0 ? (
					<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
						No one is assigned yet.{canAssign ? " Use the form below." : ""}
					</p>
				) : (
					<ul className="flex flex-col gap-1 rounded-lg border bg-card p-2 text-sm shadow-sm">
						{plan.assignments.map((a) => {
							const isOwn =
								user.personId !== null && a.person.id === user.personId;
							return (
								<li
									key={a.id}
									className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-muted/50"
								>
									<span className="w-40 shrink-0 font-medium">
										{a.teamPosition.name}
									</span>
									<span className="min-w-0 flex-1 truncate">
										{a.person.firstName} {a.person.lastName}
										{isOwn ? (
											<span className="ml-2 text-muted-foreground text-xs">
												(you)
											</span>
										) : null}
									</span>
									<span
										className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-xs ${ASSIGNMENT_STATUS_CLASS[a.status]}`}
									>
										{ASSIGNMENT_STATUS_LABEL[a.status]}
									</span>
									{isOwn && a.status !== "confirmed" ? (
										<form action={respondToAssignmentFormAction}>
											<input type="hidden" name="assignmentId" value={a.id} />
											<input type="hidden" name="planId" value={plan.id} />
											<input type="hidden" name="response" value="confirmed" />
											<Button
												type="submit"
												variant="outline"
												size="sm"
												className="shrink-0"
											>
												Confirm
											</Button>
										</form>
									) : null}
									{isOwn && a.status !== "declined" ? (
										<form action={respondToAssignmentFormAction}>
											<input type="hidden" name="assignmentId" value={a.id} />
											<input type="hidden" name="planId" value={plan.id} />
											<input type="hidden" name="response" value="declined" />
											<Button
												type="submit"
												variant="outline"
												size="sm"
												className="shrink-0"
											>
												Decline
											</Button>
										</form>
									) : null}
									{canAssign ? (
										<form action={unassignPersonFormAction}>
											<input type="hidden" name="id" value={a.id} />
											<input type="hidden" name="planId" value={plan.id} />
											<Button
												type="submit"
												variant="ghost"
												size="sm"
												aria-label="Unassign"
											>
												×
											</Button>
										</form>
									) : null}
								</li>
							);
						})}
					</ul>
				)}

				{canAssign && teamPositions.length > 0 && people.length > 0 ? (
					<form
						action={assignPersonFormAction}
						className="flex flex-col gap-3 rounded-lg border border-dashed bg-card/30 p-4 text-sm"
					>
						<p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
							Assign someone
						</p>
						<input type="hidden" name="planId" value={plan.id} />
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto]">
							<select
								name="teamPositionId"
								required
								defaultValue=""
								aria-label="Team position"
								className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
							>
								<option value="" disabled>
									Pick a position…
								</option>
								{teamPositions.map((p) => (
									<option key={p.id} value={p.id}>
										{p.name}
									</option>
								))}
							</select>
							<select
								name="personId"
								required
								defaultValue=""
								aria-label="Person"
								className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
							>
								<option value="" disabled>
									Pick a person…
								</option>
								{people.map((p) => (
									<option key={p.id} value={p.id}>
										{p.lastName}, {p.firstName}
									</option>
								))}
							</select>
							<Button type="submit" size="sm">
								Assign
							</Button>
						</div>
						<p className="text-muted-foreground text-xs">
							Assigning at a position that's already filled replaces the prior
							person and resets their response.
						</p>
					</form>
				) : null}
			</section>
		</main>
	);
}
