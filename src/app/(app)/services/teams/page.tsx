// Serve teams (docs/07 § 47, layout § 66): one wide table — name, leaders,
// members, positions, last scheduled, created. Tap a team to open it.
// "Add team" and Actions top right; archived teams below. On a phone the
// table becomes rows.

import {
	CalendarRange,
	ChevronRight,
	Inbox,
	ListChecks,
	MoreHorizontal,
	Plus,
	Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Menu } from "@/components/menu";
import { menuItem } from "@/components/menu-item";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	createTeamFormAction,
	setTeamActiveFormAction,
} from "@/modules/scheduling/actions";
import { listTeams } from "@/modules/scheduling/queries";
import { countPendingServeRequests } from "@/modules/scheduling/requests-queries";
import {
	createdLabel,
	lastScheduledLabel,
} from "@/modules/scheduling/team-format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Serve teams" };

export default async function TeamsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	const canManage = can(user, "team.manage");
	if (!canManage && !can(user, "serviceplan.assign")) notFound();
	const { msg } = await searchParams;
	const [teams, pending] = await Promise.all([
		listTeams(user),
		countPendingServeRequests(user),
	]);
	const active = teams.filter((t) => t.isActive);
	const archived = teams.filter((t) => !t.isActive);

	return (
		<main className="mx-auto flex w-full max-w-6xl flex-col gap-4">
			<Link
				href="/services"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Services
			</Link>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<p className="text-muted-foreground text-sm">Heart City Church</p>
					<h1 className="font-bold font-heading text-3xl">Serve teams</h1>
				</div>
				<div className="flex items-center gap-2">
					<Menu
						label={
							<>
								Actions <MoreHorizontal className="size-4" aria-hidden />
							</>
						}
						summaryClassName="h-9 rounded-xl border border-border px-3 font-medium text-sm hover:bg-accent"
					>
						<Link href="/services/teams/requests" className={menuItem}>
							<Inbox className="size-4" aria-hidden /> Requests to join
							{pending ? (
								<span className="ml-auto rounded-full bg-hc-sun px-2 text-hc-deep text-xs">
									{pending}
								</span>
							) : null}
						</Link>
						<Link href="/services/schedule" className={menuItem}>
							<CalendarRange className="size-4" aria-hidden /> Schedule matrix
						</Link>
						<Link href="/services" className={menuItem}>
							<ListChecks className="size-4" aria-hidden /> Plans
						</Link>
					</Menu>
					{canManage ? (
						<Menu
							label={
								<>
									<Plus className="size-4" aria-hidden /> Add team
								</>
							}
							summaryClassName="h-9 rounded-xl bg-primary px-3 font-medium text-primary-foreground text-sm hover:bg-primary/90"
						>
							<form
								action={createTeamFormAction}
								className="flex w-72 flex-col gap-2 p-2"
							>
								<label htmlFor="new-team" className="font-semibold text-sm">
									New team
								</label>
								<Input
									id="new-team"
									name="name"
									required
									maxLength={80}
									placeholder="e.g. Band, Greeters, Kids"
								/>
								<Button type="submit" size="sm">
									Add team
								</Button>
							</form>
						</Menu>
					) : null}
				</div>
			</div>

			{pending ? (
				<Link
					href="/services/teams/requests"
					className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/5 px-4 py-2.5 font-medium text-sm hover:bg-primary/10"
				>
					<span>
						{pending === 1
							? "1 person is asking to join a team"
							: `${pending} people are asking to join a team`}
					</span>
					<span aria-hidden="true">→</span>
				</Link>
			) : null}
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}

			<section className="overflow-hidden rounded-3xl border border-border bg-card">
				<div className="border-border border-b px-4 py-3 font-bold font-heading text-lg">
					{active.length} {active.length === 1 ? "team" : "teams"}
				</div>
				{active.length === 0 ? (
					<div className="flex flex-col items-center gap-2 p-8 text-center text-muted-foreground text-sm">
						<Users className="size-6" aria-hidden="true" />
						No teams yet.{canManage ? " Tap Add team to make one." : ""}
					</div>
				) : (
					<>
						<table className="hidden w-full text-sm md:table">
							<thead>
								<tr className="border-border border-b text-left text-muted-foreground text-xs uppercase tracking-widest">
									<th className="py-2 pl-4 font-semibold">Name</th>
									<th className="py-2 font-semibold">Leaders</th>
									<th className="py-2 font-semibold">Members</th>
									<th className="py-2 font-semibold">Positions</th>
									<th className="py-2 font-semibold">Last scheduled</th>
									<th className="py-2 pr-4 font-semibold">Created</th>
								</tr>
							</thead>
							<tbody>
								{active.map((t) => (
									<tr
										key={t.id}
										className="relative border-border border-b last:border-0 hover:bg-muted/50"
									>
										<td className="py-3 pl-4 font-semibold">
											<Link
												href={`/services/teams/${t.id}`}
												className="text-hc-accent after:absolute after:inset-0 hover:underline"
											>
												{t.name}
											</Link>
										</td>
										<td className="py-3 tabular-nums">{t.leaderCount}</td>
										<td className="py-3 tabular-nums">{t.memberCount}</td>
										<td className="py-3 tabular-nums">{t.positions.length}</td>
										<td className="py-3 text-muted-foreground">
											{lastScheduledLabel(t.lastScheduledAt)}
										</td>
										<td className="py-3 pr-4 text-muted-foreground">
											{createdLabel(t.createdAt)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
						<ul className="divide-y divide-border md:hidden">
							{active.map((t) => (
								<li key={t.id}>
									<Link
										href={`/services/teams/${t.id}`}
										className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
									>
										<span className="flex min-w-0 flex-1 flex-col gap-0.5">
											<span className="font-semibold text-hc-accent">
												{t.name}
											</span>
											<span className="text-muted-foreground text-xs">
												{t.memberCount}{" "}
												{t.memberCount === 1 ? "member" : "members"} ·{" "}
												{t.leaderCount}{" "}
												{t.leaderCount === 1 ? "leader" : "leaders"} ·{" "}
												{t.positions.length}{" "}
												{t.positions.length === 1 ? "position" : "positions"}
											</span>
											<span className="text-muted-foreground text-xs">
												Last scheduled {lastScheduledLabel(t.lastScheduledAt)}
											</span>
										</span>
										<ChevronRight
											className="size-4 text-muted-foreground"
											aria-hidden
										/>
									</Link>
								</li>
							))}
						</ul>
					</>
				)}
			</section>

			{canManage && archived.length ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
						Archived
					</h2>
					<ul className="divide-y divide-border rounded-3xl border border-border bg-card">
						{archived.map((t) => (
							<li key={t.id} className="flex items-center gap-3 px-4 py-2">
								<Link
									href={`/services/teams/${t.id}`}
									className="flex-1 text-muted-foreground hover:underline"
								>
									{t.name}
								</Link>
								<form action={setTeamActiveFormAction}>
									<input type="hidden" name="id" value={t.id} />
									<input type="hidden" name="active" value="1" />
									<Button type="submit" size="sm" variant="outline">
										Restore
									</Button>
								</form>
							</li>
						))}
					</ul>
				</section>
			) : null}
		</main>
	);
}
