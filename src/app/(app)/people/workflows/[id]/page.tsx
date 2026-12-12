import { Mail, Settings } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { addToWorkflowFormAction } from "@/modules/workflows/actions";
import { DueBadge } from "@/modules/workflows/components/due-badge";
import { getBoard, searchPeopleForWorkflow } from "@/modules/workflows/queries";

export const dynamic = "force-dynamic";

export default async function WorkflowBoardPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{
		msg?: string;
		done?: string;
		find?: string;
		mine?: string;
	}>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "workflow.work")) notFound();
	const { id } = await params;
	const sp = await searchParams;
	const onlyMine = sp.mine === "1";
	const now = new Date();
	const board = await getBoard(user, id, { onlyMine, now });
	if (!board) notFound();
	const find = (sp.find ?? "").slice(0, 80);
	const found = find ? await searchPeopleForWorkflow(user, find, now) : [];
	const here = `/people/workflows/${board.id}${onlyMine ? "?mine=1" : ""}`;

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-5">
			<div className="flex items-center gap-2">
				<Link
					href="/people/workflows"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Workflows
				</Link>
				{can(user, "workflow.manage") ? (
					<Button asChild size="sm" variant="outline" className="ml-auto">
						<Link href={`/people/workflows/${board.id}/settings`}>
							<Settings className="size-4" aria-hidden /> Steps &amp; settings
						</Link>
					</Button>
				) : null}
			</div>
			<div>
				<h1 className="font-bold font-heading text-2xl">{board.name}</h1>
				{board.description ? (
					<p className="text-muted-foreground text-sm">{board.description}</p>
				) : null}
			</div>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4">
				<h2 className="font-semibold">Add someone</h2>
				<form method="get" className="flex gap-2">
					{onlyMine ? <input type="hidden" name="mine" value="1" /> : null}
					<input
						name="find"
						defaultValue={find}
						placeholder="Search by name"
						aria-label="Search by name"
						className={fieldCls}
					/>
					<Button type="submit" size="sm" variant="outline">
						Search
					</Button>
				</form>
				{find && found.length === 0 ? (
					<p className="text-muted-foreground text-sm">Nobody found.</p>
				) : null}
				{found.length > 0 ? (
					<ul className="flex flex-col divide-y divide-border">
						{found.map((p) => (
							<li key={p.id} className="flex items-center gap-2 py-1.5">
								<span className="min-w-0 flex-1 truncate text-sm">
									{p.name}
								</span>
								<form action={addToWorkflowFormAction}>
									<input type="hidden" name="workflowId" value={board.id} />
									<input type="hidden" name="personId" value={p.id} />
									<input type="hidden" name="back" value={here} />
									<Button type="submit" size="sm">
										Add
									</Button>
								</form>
							</li>
						))}
					</ul>
				) : null}
			</section>

			<nav aria-label="Show" className="flex gap-2">
				<Link
					href={`/people/workflows/${board.id}`}
					aria-current={!onlyMine ? "page" : undefined}
					className="rounded-full border border-border px-3 py-1 text-sm aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
				>
					Everyone
				</Link>
				<Link
					href={`/people/workflows/${board.id}?mine=1`}
					aria-current={onlyMine ? "page" : undefined}
					className="rounded-full border border-border px-3 py-1 text-sm aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
				>
					Mine
				</Link>
			</nav>

			{board.steps.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					This workflow has no steps yet.
				</p>
			) : (
				<div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
					{board.steps.map((s, i) => (
						<section
							key={s.id}
							className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-card p-3"
						>
							<header className="flex items-start gap-2">
								<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted font-medium text-xs">
									{i + 1}
								</span>
								<div className="min-w-0 flex-1">
									<h2 className="font-semibold text-sm">
										{s.kind === "email" ? (
											<Mail
												className="mr-1 inline size-3.5 text-primary"
												aria-label="Email step"
											/>
										) : null}
										{s.name}
									</h2>
									<p className="text-muted-foreground text-xs">
										{s.kind === "email"
											? s.dueAfterDays === 0
												? "Sent right away"
												: `Sent after ${s.dueAfterDays} days`
											: s.dueAfterDays === 0
												? "Due the same day"
												: `Due in ${s.dueAfterDays} days`}
									</p>
								</div>
								<span className="rounded-full bg-muted px-2 py-0.5 text-xs">
									{s.cards.length}
								</span>
							</header>
							{s.cards.length === 0 ? (
								<p className="py-2 text-center text-muted-foreground text-xs">
									Nobody here.
								</p>
							) : (
								<ul className="flex flex-col gap-1.5">
									{s.cards.map((c) => (
										<li key={c.id}>
											<Link
												href={`/people/workflows/cards/${c.id}`}
												className="flex flex-col gap-1 rounded-xl border border-border px-3 py-2 hover:bg-muted/50"
											>
												<span className="truncate font-medium text-sm">
													{c.name}
												</span>
												<span className="flex flex-wrap items-center gap-1.5 text-muted-foreground text-xs">
													<DueBadge dueAt={c.dueAt} due={c.due} now={now} />
													{c.mine ? "You" : (c.assignee ?? "Nobody yet")}
												</span>
											</Link>
										</li>
									))}
								</ul>
							)}
						</section>
					))}
				</div>
			)}

			{board.finished.length > 0 ? (
				<details className="rounded-2xl border border-border bg-card p-4">
					<summary className="cursor-pointer font-medium">
						Finished recently ({board.finished.length})
					</summary>
					<ul className="mt-2 flex flex-col divide-y divide-border">
						{board.finished.map((c) => (
							<li key={c.id}>
								<Link
									href={`/people/workflows/cards/${c.id}`}
									className="flex items-center gap-2 py-2 text-sm hover:underline"
								>
									<span className="min-w-0 flex-1 truncate">{c.name}</span>
									<span className="text-muted-foreground text-xs">
										{c.status === "completed" ? "Completed" : "Removed"}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</details>
			) : null}
		</main>
	);
}
