// Workflows list (docs/07 § 135): every workflow in one table — people in
// it, due today, overdue, nobody assigned, automations — plus "New
// workflow", which always starts blank.

import { MoreHorizontal, Plus, Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Menu } from "@/components/menu";
import {
	menuButton,
	menuButtonPrimary,
	menuItem,
} from "@/components/menu-item";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";
import { createWorkflowFormAction } from "@/modules/workflows/actions";
import { listWorkflows } from "@/modules/workflows/queries";

export const dynamic = "force-dynamic";

function Count({ n, tone }: { n: number; tone?: "coral" | "sun" }) {
	if (n === 0) return <span className="text-muted-foreground">0</span>;
	const c =
		tone === "coral"
			? "bg-hc-coral text-white"
			: tone === "sun"
				? "bg-hc-sun/30 text-foreground"
				: "";
	return tone ? (
		<span
			className={`rounded-full px-2 py-0.5 font-semibold tabular-nums ${c}`}
		>
			{n}
		</span>
	) : (
		<span className="tabular-nums">{n}</span>
	);
}

export default async function WorkflowsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string; q?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "workflow.work")) notFound();
	const sp = await searchParams;
	const q = (sp.q ?? "").trim();
	const all = await listWorkflows(user);
	const workflows = all.filter(
		(w) => !q || w.name.toLowerCase().includes(q.toLowerCase()),
	);
	const manage = can(user, "workflow.manage");

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/people", label: "People" }}
				title="Workflows"
				description="Follow-up steps for people — tasks for your team and emails that go out on their own. Forms can add people automatically."
				actions={
					<>
						<Link
							href="/tasks"
							className={`${menuButton} inline-flex items-center`}
						>
							My tasks
						</Link>
						{manage ? (
							<Menu
								label={
									<>
										<Plus className="size-5" aria-hidden /> New workflow
									</>
								}
								summaryClassName={`${menuButtonPrimary} inline-flex items-center gap-2`}
							>
								<form
									action={createWorkflowFormAction}
									className="flex w-72 flex-col gap-3 p-2"
								>
									<label htmlFor="new-wf-name" className="grid gap-1 text-sm">
										<span className="font-medium">Workflow name</span>
										<Input
											id="new-wf-name"
											name="name"
											required
											maxLength={120}
											placeholder="e.g. Baptism"
											autoFocus
										/>
									</label>
									<p className="text-muted-foreground text-xs">
										Starts blank. You&rsquo;ll add the steps next.
									</p>
									<Button type="submit">Create workflow</Button>
								</form>
							</Menu>
						) : null}
					</>
				}
			/>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<form action="/people/workflows" className="relative max-w-xl">
				<Search
					className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
					aria-hidden
				/>
				<Input
					name="q"
					defaultValue={q}
					placeholder="Search workflows"
					aria-label="Search workflows"
					className="pl-11"
				/>
			</form>

			{workflows.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">
					{all.length === 0
						? "No workflows yet. Tap New workflow to start one from scratch."
						: "No workflows match."}
				</p>
			) : (
				<div className="overflow-x-auto rounded-2xl border border-border bg-card">
					<table className="w-full min-w-[760px] text-left text-sm">
						<thead className="border-border border-b text-muted-foreground">
							<tr>
								<th className="px-4 py-3 font-medium">Name</th>
								<th className="px-3 py-3 font-medium">My cards</th>
								<th className="px-3 py-3 font-medium">In it</th>
								<th className="px-3 py-3 font-medium">Due today</th>
								<th className="px-3 py-3 font-medium">Overdue</th>
								<th className="px-3 py-3 font-medium">Unassigned</th>
								<th className="px-3 py-3 font-medium">Automations</th>
								<th className="px-3 py-3">
									<span className="sr-only">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-border">
							{workflows.map((w) => (
								<tr key={w.id} className="hover:bg-muted/40">
									<td className="px-4 py-3">
										<Link
											href={`/people/workflows/${w.id}`}
											className="font-semibold text-base hover:underline"
										>
											{w.name}
										</Link>
										<p className="text-muted-foreground text-xs">
											{w.steps === 0
												? "No steps yet"
												: `${w.steps} ${w.steps === 1 ? "step" : "steps"}`}
										</p>
									</td>
									<td className="px-3 py-3">
										<Count n={w.mine} />
									</td>
									<td className="px-3 py-3">
										<Count n={w.active} />
									</td>
									<td className="px-3 py-3">
										<Count n={w.ready} tone="sun" />
									</td>
									<td className="px-3 py-3">
										<Count n={w.overdue} tone="coral" />
									</td>
									<td className="px-3 py-3">
										<Count n={w.unassigned} />
									</td>
									<td className="px-3 py-3">
										<Count n={w.automations} />
									</td>
									<td className="px-3 py-3 text-right">
										<Menu
											label={
												<MoreHorizontal
													className="size-5"
													aria-label={`Actions for ${w.name}`}
												/>
											}
											summaryClassName="inline-flex size-11 items-center justify-center rounded-full hover:bg-muted"
										>
											<Link
												href={`/people/workflows/${w.id}`}
												className={menuItem}
											>
												Open board
											</Link>
											{manage ? (
												<Link
													href={`/people/workflows/${w.id}/settings`}
													className={menuItem}
												>
													Edit steps &amp; settings
												</Link>
											) : null}
										</Menu>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</main>
	);
}
