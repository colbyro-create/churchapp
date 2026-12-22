import { ArrowDown, ArrowUp, Mail, Zap } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import {
	areaCls,
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import {
	addStepFormAction,
	deleteWorkflowFormAction,
	moveStepFormAction,
	removeStepFormAction,
	removeTriggerFormAction,
	saveWorkflowFormAction,
	updateStepFormAction,
} from "@/modules/workflows/actions";
import { StepInputs } from "@/modules/workflows/components/step-inputs";
import { TriggerForm } from "@/modules/workflows/components/trigger-form";
import {
	getWorkflowAutomations,
	getWorkflowSettings,
	workerChoices,
} from "@/modules/workflows/queries";
import { MAX_STEPS } from "@/modules/workflows/rules";

export const dynamic = "force-dynamic";

export default async function WorkflowSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "workflow.manage")) notFound();
	const { id } = await params;
	const { msg, done } = await searchParams;
	const [wf, workers, auto] = await Promise.all([
		getWorkflowSettings(user, id),
		workerChoices(user),
		getWorkflowAutomations(user, id),
	]);
	if (!wf) notFound();
	const here = `/people/workflows/${wf.id}/settings`;
	const nameOf = (uid: string | null) =>
		workers.find((w) => w.id === uid)?.name;

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: `/people/workflows/${wf.id}`, label: wf.name }}
				title="Steps &amp; settings"
			/>
			<Msg msg={msg} />
			<Done msg={done} />

			<section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
				<h2 className="font-semibold">Settings</h2>
				<form action={saveWorkflowFormAction} className="grid gap-3">
					<input type="hidden" name="id" value={wf.id} />
					<input type="hidden" name="back" value={here} />
					<label className="grid gap-1 text-sm">
						<span className="font-medium">Name</span>
						<input
							name="name"
							required
							defaultValue={wf.name}
							className={fieldCls}
						/>
					</label>
					<label className="grid gap-1 text-sm">
						<span className="font-medium">Description</span>
						<textarea
							name="description"
							rows={2}
							defaultValue={wf.description ?? ""}
							className={areaCls}
						/>
					</label>
					<label className="grid gap-1 text-sm">
						<span className="font-medium">New people go to</span>
						<select
							name="defaultAssigneeUserId"
							defaultValue={wf.defaultAssigneeUserId ?? ""}
							className={fieldCls}
						>
							<option value="">Nobody (someone picks them up)</option>
							{workers.map((w) => (
								<option key={w.id} value={w.id}>
									{w.name}
								</option>
							))}
						</select>
						<span className="text-muted-foreground text-xs">
							Used when a step doesn&rsquo;t name someone.
						</span>
					</label>
					<div>
						<Button type="submit" size="sm">
							Save settings
						</Button>
					</div>
				</form>
				{wf.forms.length > 0 ? (
					<p className="text-muted-foreground text-xs">
						Forms that add people here:{" "}
						{wf.forms.map((f, i) => (
							<span key={f.id}>
								{i > 0 ? ", " : ""}
								<Link href={`/people/forms/${f.id}`} className="underline">
									{f.title}
								</Link>
							</span>
						))}
					</p>
				) : (
					<p className="text-muted-foreground text-xs">
						Tip: a form (People → Forms) can add everyone who sends it to this
						workflow.
					</p>
				)}
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="font-semibold">Steps</h2>
				{wf.steps.length === 0 ? (
					<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
						No steps yet. Add one below.
					</p>
				) : (
					<ol className="flex flex-col gap-2">
						{wf.steps.map((s, i) => (
							<li
								key={s.id}
								className="rounded-2xl border border-border bg-card"
							>
								<div className="flex items-start gap-2 p-3">
									<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted font-medium text-xs">
										{i + 1}
									</span>
									<div className="min-w-0 flex-1">
										<p className="font-medium">
											{s.kind === "email" ? (
												<Mail
													className="mr-1 inline size-4 text-primary"
													aria-label="Email step"
												/>
											) : null}
											{s.name}
										</p>
										<p className="text-muted-foreground text-xs">
											{s.kind === "email"
												? `Email after ${s.dueAfterDays} days`
												: `Task due in ${s.dueAfterDays} days${nameOf(s.assigneeUserId) ? ` · ${nameOf(s.assigneeUserId)}` : ""}`}
											{s.active > 0 ? ` · ${s.active} on it now` : ""}
										</p>
									</div>
									<form action={moveStepFormAction}>
										<input type="hidden" name="id" value={s.id} />
										<input type="hidden" name="dir" value="up" />
										<input type="hidden" name="back" value={here} />
										<Button
											type="submit"
											size="icon"
											variant="ghost"
											disabled={i === 0}
											aria-label={`Move “${s.name}” up`}
										>
											<ArrowUp className="size-4" />
										</Button>
									</form>
									<form action={moveStepFormAction}>
										<input type="hidden" name="id" value={s.id} />
										<input type="hidden" name="dir" value="down" />
										<input type="hidden" name="back" value={here} />
										<Button
											type="submit"
											size="icon"
											variant="ghost"
											disabled={i === wf.steps.length - 1}
											aria-label={`Move “${s.name}” down`}
										>
											<ArrowDown className="size-4" />
										</Button>
									</form>
								</div>
								<details className="border-border border-t px-3 py-2">
									<summary className="cursor-pointer text-muted-foreground text-sm">
										Edit
									</summary>
									<form
										action={updateStepFormAction}
										className="mt-3 grid gap-3"
									>
										<input type="hidden" name="id" value={s.id} />
										<input type="hidden" name="back" value={here} />
										<StepInputs workers={workers} value={s} />
										<div>
											<Button type="submit" size="sm">
												Save step
											</Button>
										</div>
									</form>
									<form action={removeStepFormAction} className="mt-2">
										<input type="hidden" name="id" value={s.id} />
										<input type="hidden" name="back" value={here} />
										<ConfirmSubmit
											message="Remove this step?"
											className="text-rose-600"
										>
											Remove step
										</ConfirmSubmit>
									</form>
								</details>
							</li>
						))}
					</ol>
				)}
				{wf.steps.length < MAX_STEPS ? (
					<details className="rounded-2xl border border-border bg-card p-4">
						<summary className="cursor-pointer font-medium">Add a step</summary>
						<form action={addStepFormAction} className="mt-3 grid gap-3">
							<input type="hidden" name="workflowId" value={wf.id} />
							<input type="hidden" name="back" value={here} />
							<StepInputs workers={workers} />
							<div>
								<Button type="submit" size="sm">
									Add step
								</Button>
							</div>
						</form>
					</details>
				) : null}
			</section>

			<section
				id="automations"
				className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
			>
				<div>
					<h2 className="flex items-center gap-2 font-semibold">
						<Zap className="size-4 text-hc-teal-dark" aria-hidden="true" />
						Start automatically
					</h2>
					<p className="text-muted-foreground text-sm">
						People are added to the first step on their own. Each person is only
						ever added once by an automation, even after they finish. Children
						(18 and under) go to admins and staff and never get emails.
					</p>
				</div>
				{auto.rows.length ? (
					<ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
						{auto.rows.map((r) => (
							<li
								key={r.id}
								className="flex flex-wrap items-center justify-between gap-3 p-3"
							>
								<div className="min-w-0">
									<p className="font-medium">{r.text}</p>
									<p className="text-muted-foreground text-sm">
										{r.added === 0
											? "Nobody added yet"
											: `Added ${r.added} ${r.added === 1 ? "person" : "people"} so far`}
									</p>
								</div>
								<form action={removeTriggerFormAction}>
									<input type="hidden" name="id" value={r.id} />
									<input
										type="hidden"
										name="back"
										value={`${here}#automations`}
									/>
									<Button type="submit" variant="outline" size="sm">
										Remove
									</Button>
								</form>
							</li>
						))}
					</ul>
				) : (
					<p className="rounded-xl border border-dashed p-3 text-muted-foreground text-sm">
						None yet — people are only added by hand or from a form.
					</p>
				)}
				{wf.steps.length === 0 ? (
					<p className="text-muted-foreground text-sm">
						Add a step first, then choose what starts this workflow.
					</p>
				) : (
					<details
						className="rounded-xl border border-border p-3"
						open={auto.rows.length === 0}
					>
						<summary className="cursor-pointer font-medium">
							Add an automation
						</summary>
						<div className="mt-3">
							<TriggerForm
								workflowId={wf.id}
								back={`${here}#automations`}
								choices={auto.choices}
							/>
						</div>
					</details>
				)}
			</section>

			<section className="flex flex-col gap-2 rounded-2xl border border-rose-200 p-4 dark:border-rose-900">
				<h2 className="font-semibold">Delete workflow</h2>
				<p className="text-muted-foreground text-sm">
					Everyone on it stops getting steps and emails. Forms stop adding
					people to it.
				</p>
				<form action={deleteWorkflowFormAction}>
					<input type="hidden" name="id" value={wf.id} />
					<ConfirmSubmit
						message="Delete this workflow?"
						variant="outline"
						className="text-rose-600"
					>
						Delete workflow
					</ConfirmSubmit>
				</form>
			</section>
		</main>
	);
}
