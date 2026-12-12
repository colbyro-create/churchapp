import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ComingSoon } from "@/components/shell/coming-soon";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";
import { completeStepFormAction } from "@/modules/workflows/actions";
import { DueBadge } from "@/modules/workflows/components/due-badge";
import { listMyTasks, type TaskRow } from "@/modules/workflows/queries";

export const metadata: Metadata = { title: "Tasks" };
export const dynamic = "force-dynamic";

function TaskList({
	rows,
	now,
	canDone,
}: {
	rows: TaskRow[];
	now: Date;
	canDone: boolean;
}) {
	return (
		<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
			{rows.map((t) => (
				<li key={t.id} className="flex items-center gap-3 px-4 py-3">
					<Link
						href={`/people/workflows/cards/${t.id}`}
						className="min-w-0 flex-1"
					>
						<p className="truncate font-medium hover:underline">
							{t.stepName}: {t.name}
						</p>
						<p className="flex flex-wrap items-center gap-1.5 text-muted-foreground text-xs">
							<DueBadge dueAt={t.dueAt} due={t.due} now={now} />
							{t.workflowName}
						</p>
					</Link>
					{canDone ? (
						<form action={completeStepFormAction}>
							<input type="hidden" name="id" value={t.id} />
							<input type="hidden" name="back" value="/tasks" />
							<Button type="submit" size="sm" variant="outline">
								Done
							</Button>
						</form>
					) : null}
				</li>
			))}
		</ul>
	);
}

export default async function TasksPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "workflow.work")) {
		return (
			<ComingSoon icon={ListChecks} title="No tasks here">
				Follow-up tasks from workflows show up here for staff and leaders who
				help with People.
			</ComingSoon>
		);
	}
	const { msg, done } = await searchParams;
	const now = new Date();
	const { mine, unassigned } = await listMyTasks(user, now);

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<div className="flex items-center">
				<h1 className="font-bold font-heading text-2xl">My tasks</h1>
				<Button asChild size="sm" variant="outline" className="ml-auto">
					<Link href="/people/workflows">Workflows</Link>
				</Button>
			</div>
			<Msg msg={msg} />
			<Done msg={done} />
			{mine.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					You&rsquo;re all caught up. 🎉
				</p>
			) : (
				<TaskList rows={mine} now={now} canDone />
			)}
			{unassigned.length > 0 ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-semibold">Nobody has these yet</h2>
					<p className="text-muted-foreground text-sm">
						Open one to give it to yourself or someone else.
					</p>
					<TaskList rows={unassigned} now={now} canDone={false} />
				</section>
			) : null}
		</main>
	);
}
