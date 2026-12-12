// Congregation app — a team leader schedules one service for their team
// (docs/07 § 63). Only people on that position's roster, adults only.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { Notices } from "@/modules/congregation/components/notices";
import { getTeamPlanBoard } from "@/modules/scheduling/queries";
import {
	leadAssignFormAction,
	leadUnassignFormAction,
} from "@/modules/scheduling/team-actions";
import { getLeadPlanHeader } from "@/modules/scheduling/team-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Schedule my team" };

const STATUS: Record<string, { label: string; cls: string }> = {
	confirmed: {
		label: "Accepted",
		cls: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
	},
	unconfirmed: {
		label: "Waiting",
		cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
	},
	declined: { label: "Can't serve", cls: "bg-destructive/10 text-destructive" },
};

const selectCls =
	"h-11 min-w-0 flex-1 rounded-xl border border-input bg-transparent px-3 text-base";

export default async function LeadPlanPage({
	params,
	searchParams,
}: {
	params: Promise<{ planId: string }>;
	searchParams: Promise<{ team?: string; msg?: string; done?: string }>;
}) {
	const [{ planId }, sp] = await Promise.all([params, searchParams]);
	if (!sp.team) notFound();
	const user = await getCurrentUser();
	const head = await getLeadPlanHeader(user, sp.team, planId);
	if (!head) notFound();
	const board = await getTeamPlanBoard(user, head.team.id, planId);
	if (!board) notFound();
	const here = `/my/serving/team/${planId}?team=${head.team.id}`;
	return (
		<main className="flex flex-col gap-5">
			<Link
				href={`/my/serving/team?team=${head.team.id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {head.team.name}
			</Link>
			<header>
				<h1 className="font-extrabold font-heading text-2xl tracking-tight">
					{head.plan.title}
				</h1>
				<p className="text-muted-foreground text-sm">
					{head.plan.when} · {head.team.name}
				</p>
			</header>
			<Notices done={sp.done} msg={sp.msg} />
			{board.blockedOut.length ? (
				<p className="hc-card p-3 text-sm">
					<span className="font-semibold">Away that day: </span>
					{board.blockedOut.join(", ")}
				</p>
			) : null}
			{board.positions.length === 0 ? (
				<p className="hc-card p-4 text-sm">This team has no positions yet.</p>
			) : null}
			{board.positions.map((pos) => (
				<section key={pos.id} className="hc-card flex flex-col gap-3 p-4">
					<div className="flex items-center gap-2">
						<h2 className="flex-1 font-bold font-heading">{pos.name}</h2>
						<span className="text-muted-foreground text-xs">
							{pos.open > 0 ? `${pos.open} open` : "Full"}
						</span>
					</div>
					{pos.assignments.length ? (
						<ul className="flex flex-col gap-2">
							{pos.assignments.map((a) => (
								<li key={a.id} className="flex flex-wrap items-center gap-2">
									<span className="min-w-0 flex-1">
										<span className="block truncate font-medium text-sm">
											{a.hidden ? "Youth volunteer" : a.name}
										</span>
										{a.warnings.length ? (
											<span className="block text-amber-700 text-xs dark:text-amber-300">
												{a.warnings.join(", ")}
											</span>
										) : null}
									</span>
									<span
										className={`rounded-full px-2 py-0.5 text-xs ${STATUS[a.status].cls}`}
									>
										{STATUS[a.status].label}
									</span>
									{!a.hidden && !head.plan.past ? (
										<form action={leadUnassignFormAction}>
											<input type="hidden" name="id" value={a.id} />
											<input type="hidden" name="back" value={here} />
											<Button
												type="submit"
												variant="ghost"
												size="sm"
												aria-label={`Take ${a.name} off ${pos.name}`}
											>
												Remove
											</Button>
										</form>
									) : null}
								</li>
							))}
						</ul>
					) : (
						<p className="text-muted-foreground text-sm">No one yet.</p>
					)}
					{head.plan.past ? null : pos.onTeam.length ? (
						<form action={leadAssignFormAction} className="flex gap-2">
							<input type="hidden" name="planId" value={planId} />
							<input type="hidden" name="teamPositionId" value={pos.id} />
							<input type="hidden" name="back" value={here} />
							<select
								name="personId"
								required
								defaultValue=""
								aria-label={`Schedule someone for ${pos.name}`}
								className={selectCls}
							>
								<option value="" disabled>
									Pick someone…
								</option>
								{pos.onTeam.map((o) => (
									<option key={o.id} value={o.id}>
										{o.label}
									</option>
								))}
							</select>
							<Button type="submit" className="h-11 rounded-xl">
								Add
							</Button>
						</form>
					) : (
						<p className="text-muted-foreground text-xs">
							No one else on this position's roster. Ask the church office to
							add people.
						</p>
					)}
				</section>
			))}
			<p className="text-muted-foreground text-xs">
				People you add get a message asking them to accept. Anyone 18 or under
				is scheduled by staff.
			</p>
		</main>
	);
}
