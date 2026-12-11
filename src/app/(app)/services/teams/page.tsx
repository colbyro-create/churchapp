// Serve teams (docs/07 § 47): each team has positions, and each position
// a roster of people who can serve it. Scheduling shows them first.
import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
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
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/services"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Services
			</Link>
			<div>
				<h1 className="font-extrabold font-heading text-2xl tracking-tight">
					Serve teams
				</h1>
				<p className="text-muted-foreground text-sm">
					Each team has positions. Add the people who can serve each position,
					and they'll be listed first when you schedule.
				</p>
			</div>
			{pending ? (
				<Link
					href="/services/teams/requests"
					className="flex items-center justify-between gap-3 rounded-3xl border border-primary/40 bg-primary/5 px-4 py-3 font-medium text-sm hover:bg-primary/10"
				>
					<span>
						{pending === 1
							? "1 person is asking to join a team"
							: `${pending} people are asking to join a team`}
					</span>
					<span aria-hidden="true">→</span>
				</Link>
			) : (
				<Link
					href="/services/teams/requests"
					className="text-muted-foreground text-sm hover:underline"
				>
					Requests to join →
				</Link>
			)}
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			{active.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed p-8 text-center text-muted-foreground text-sm">
					<Users className="size-6" aria-hidden="true" />
					No teams yet.{canManage ? " Add your first one below." : ""}
				</div>
			) : (
				<ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card">
					{active.map((t) => (
						<li key={t.id}>
							<Link
								href={`/services/teams/${t.id}`}
								className="flex flex-col gap-1 px-4 py-3 hover:bg-muted/50"
							>
								<span className="font-semibold">{t.name}</span>
								<span className="text-muted-foreground text-xs">
									{t.positions.length
										? t.positions
												.map((p) => `${p.name} (${p.volunteerCount})`)
												.join(" · ")
										: "No positions yet"}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
			{canManage ? (
				<section className="rounded-3xl border border-border bg-card p-4">
					<h2 className="mb-3 font-semibold text-sm">Add a team</h2>
					<form action={createTeamFormAction} className="flex gap-2">
						<Input
							name="name"
							required
							maxLength={80}
							placeholder="e.g. Worship, Greeters, Kids"
							aria-label="Team name"
						/>
						<Button type="submit">Add</Button>
					</form>
				</section>
			) : null}
			{canManage && archived.length ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
						Archived
					</h2>
					<ul className="divide-y divide-border rounded-3xl border border-border bg-card">
						{archived.map((t) => (
							<li key={t.id} className="flex items-center gap-3 px-4 py-2">
								<span className="flex-1 text-muted-foreground">{t.name}</span>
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
