import { Workflow as WorkflowIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";
import { createWorkflowFormAction } from "@/modules/workflows/actions";
import { listWorkflows } from "@/modules/workflows/queries";
import { TEMPLATES } from "@/modules/workflows/rules";

export const dynamic = "force-dynamic";

export default async function WorkflowsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "workflow.work")) notFound();
	const { msg, done } = await searchParams;
	const workflows = await listWorkflows(user);
	const manage = can(user, "workflow.manage");

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<div className="flex items-center">
				<Link
					href="/people"
					className="text-muted-foreground text-sm hover:underline"
				>
					← People
				</Link>
				<Button asChild size="sm" variant="outline" className="ml-auto">
					<Link href="/tasks">My tasks</Link>
				</Button>
			</div>
			<div>
				<h1 className="font-bold font-heading text-2xl">Workflows</h1>
				<p className="text-muted-foreground text-sm">
					Follow-up steps for people, like welcoming a new guest. Each step is a
					task for someone on staff or an email that goes out on its own.
				</p>
			</div>
			<Msg msg={msg} />
			<Done msg={done} />

			{workflows.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No workflows yet.
				</p>
			) : (
				<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{workflows.map((w) => (
						<li key={w.id}>
							<Link
								href={`/people/workflows/${w.id}`}
								className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
							>
								<WorkflowIcon
									className="size-5 shrink-0 text-primary"
									aria-hidden
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium">{w.name}</p>
									<p className="truncate text-muted-foreground text-xs">
										{w.steps} {w.steps === 1 ? "step" : "steps"} · {w.active}{" "}
										{w.active === 1 ? "person" : "people"}
										{w.mine > 0 ? ` · ${w.mine} yours` : ""}
									</p>
								</div>
								{w.overdue > 0 ? (
									<span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-rose-800 text-xs dark:bg-rose-950 dark:text-rose-200">
										{w.overdue} overdue
									</span>
								) : null}
							</Link>
						</li>
					))}
				</ul>
			)}

			{manage ? (
				<section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
					<h2 className="font-semibold">Make a workflow</h2>
					<div className="grid gap-2 sm:grid-cols-3">
						{TEMPLATES.map((t) => (
							<form key={t.key} action={createWorkflowFormAction}>
								<input type="hidden" name="template" value={t.key} />
								<Button
									type="submit"
									variant="outline"
									className="h-auto w-full flex-col items-start gap-0.5 whitespace-normal py-3 text-left"
								>
									<span className="font-medium">
										{t.key === "blank" ? "Blank" : t.name}
									</span>
									<span className="font-normal text-muted-foreground text-xs">
										{t.steps.length === 0
											? "Start from nothing"
											: `${t.steps.length} steps`}
									</span>
								</Button>
							</form>
						))}
					</div>
				</section>
			) : null}
		</main>
	);
}
