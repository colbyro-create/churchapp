import { Mail, Phone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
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
	addCardNoteFormAction,
	assignCardFormAction,
	completeStepFormAction,
	moveCardFormAction,
	removeCardFormAction,
	restoreCardFormAction,
} from "@/modules/workflows/actions";
import { DueBadge } from "@/modules/workflows/components/due-badge";
import { getCard, workerChoices } from "@/modules/workflows/queries";

export const dynamic = "force-dynamic";

const KIND_TEXT: Record<string, string> = {
	added: "Added",
	step_done: "Finished",
	moved: "Moved to",
	assigned: "Assigned",
	email_sent: "Email sent",
	email_skipped: "Email skipped",
	note: "Note",
	completed: "Finished the workflow",
	removed: "Removed from the workflow",
	restored: "Put back on the workflow",
};

export default async function WorkflowCardPage({
	params,
	searchParams,
}: {
	params: Promise<{ cardId: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "workflow.work")) notFound();
	const { cardId } = await params;
	const { msg, done } = await searchParams;
	const now = new Date();
	const card = await getCard(user, cardId, now);
	if (!card) notFound();
	const workers = await workerChoices(user, card.person.minor);
	const here = `/people/workflows/cards/${card.id}`;
	const when = new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		timeZone: "America/Chicago",
	});
	const active = card.status === "active";

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href={`/people/workflows/${card.workflow.id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {card.workflow.name}
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">
					<Link href={`/people/${card.person.id}`} className="hover:underline">
						{card.person.name}
					</Link>
				</h1>
				<div className="mt-1 flex flex-wrap gap-3 text-sm">
					{card.person.phone ? (
						<a
							href={`tel:${card.person.phone}`}
							className="inline-flex items-center gap-1 text-hc-accent hover:underline"
						>
							<Phone className="size-4" aria-hidden /> {card.person.phone}
						</a>
					) : null}
					{card.person.email ? (
						<a
							href={`mailto:${card.person.email}`}
							className="inline-flex items-center gap-1 text-hc-accent hover:underline"
						>
							<Mail className="size-4" aria-hidden /> {card.person.email}
						</a>
					) : null}
				</div>
			</div>
			<Msg msg={msg} />
			<Done msg={done} />

			<section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
				{active && card.step ? (
					<>
						<div className="flex flex-wrap items-center gap-2">
							<p className="text-muted-foreground text-xs">Current step</p>
							<DueBadge dueAt={card.dueAt} due={card.due} now={now} />
						</div>
						<h2 className="font-semibold text-lg">{card.step.name}</h2>
						{card.step.description ? (
							<p className="whitespace-pre-wrap text-sm">
								{card.step.description}
							</p>
						) : null}
						{card.step.kind === "email" ? (
							<p className="rounded-xl bg-muted p-3 text-muted-foreground text-sm">
								This email goes out on its own when it&rsquo;s due (once email
								is set up). You can also mark it done to skip it.
							</p>
						) : null}
						<form action={completeStepFormAction}>
							<input type="hidden" name="id" value={card.id} />
							<input type="hidden" name="back" value={here} />
							<Button type="submit">Mark step done</Button>
						</form>
					</>
				) : (
					<p className="text-sm">
						{card.status === "completed"
							? "Finished every step. 🎉"
							: "Removed from this workflow."}
					</p>
				)}
			</section>

			{active ? (
				<section className="grid gap-4 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
					<form action={assignCardFormAction} className="grid gap-1 text-sm">
						<input type="hidden" name="id" value={card.id} />
						<input type="hidden" name="back" value={here} />
						<label htmlFor="assignee" className="font-medium">
							Who&rsquo;s following up
						</label>
						<div className="flex gap-2">
							<select
								id="assignee"
								name="userId"
								defaultValue={card.assigneeUserId ?? ""}
								className={fieldCls}
							>
								<option value="">Nobody yet</option>
								{workers.map((w) => (
									<option key={w.id} value={w.id}>
										{w.name}
										{w.id === user.id ? " (you)" : ""}
									</option>
								))}
							</select>
							<Button type="submit" size="sm" variant="outline">
								Save
							</Button>
						</div>
					</form>
					<form action={moveCardFormAction} className="grid gap-1 text-sm">
						<input type="hidden" name="id" value={card.id} />
						<input type="hidden" name="back" value={here} />
						<label htmlFor="step" className="font-medium">
							Move to step
						</label>
						<div className="flex gap-2">
							<select
								id="step"
								name="stepId"
								defaultValue={card.step?.id}
								className={fieldCls}
							>
								{card.steps.map((s, i) => (
									<option key={s.id} value={s.id}>
										{i + 1}. {s.name}
									</option>
								))}
							</select>
							<Button type="submit" size="sm" variant="outline">
								Move
							</Button>
						</div>
					</form>
				</section>
			) : null}

			<section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
				<h2 className="font-semibold">Notes &amp; history</h2>
				<form action={addCardNoteFormAction} className="grid gap-2">
					<input type="hidden" name="id" value={card.id} />
					<input type="hidden" name="back" value={here} />
					<textarea
						name="note"
						rows={2}
						required
						placeholder="e.g. Left a voicemail"
						aria-label="Note"
						className={areaCls}
					/>
					<p className="text-muted-foreground text-xs">
						Seen by everyone who works workflows. Keep private pastoral details
						in the profile&rsquo;s notes.
					</p>
					<div>
						<Button type="submit" size="sm" variant="outline">
							Add note
						</Button>
					</div>
				</form>
				<ol className="flex flex-col gap-2">
					{card.activities.map((a) => (
						<li key={a.id} className="border-border border-l-2 pl-3 text-sm">
							<p>
								<span className="font-medium">
									{KIND_TEXT[a.kind] ?? a.kind}
								</span>
								{a.stepName && a.kind !== "note" ? ` · ${a.stepName}` : ""}
							</p>
							{a.note ? (
								<p className="whitespace-pre-wrap text-muted-foreground">
									{a.note}
								</p>
							) : null}
							<p className="text-muted-foreground text-xs">
								{when.format(a.at)}
								{a.by
									? ` · ${a.by}`
									: a.kind.startsWith("email")
										? " · automatic"
										: ""}
							</p>
						</li>
					))}
				</ol>
			</section>

			{active ? (
				<form action={removeCardFormAction}>
					<input type="hidden" name="id" value={card.id} />
					<input type="hidden" name="back" value={here} />
					<ConfirmSubmit
						message="Take them off this workflow? No more steps or emails."
						variant="outline"
						className="text-rose-600"
					>
						Remove from workflow
					</ConfirmSubmit>
				</form>
			) : (
				<form action={restoreCardFormAction}>
					<input type="hidden" name="id" value={card.id} />
					<input type="hidden" name="back" value={here} />
					<Button type="submit" variant="outline" size="sm">
						Put back on the workflow
					</Button>
				</form>
			)}
		</main>
	);
}
