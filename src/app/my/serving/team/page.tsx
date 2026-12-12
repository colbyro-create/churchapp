// Congregation app — My team (docs/07 § 63): a team leader's schedule grid
// for their own team, the next few weeks. Tap a box to schedule that
// service. Only team leaders get here; nobody 18 or under is named.
import { UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Notices } from "@/modules/congregation/components/notices";
import { ServingTabs } from "@/modules/congregation/components/serving-tabs";
import {
	getLeadMatrix,
	LEAD_WEEK_CHOICES,
	type LeadCellPerson,
	myLedTeams,
} from "@/modules/scheduling/team-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My team" };

function StatusMark({ status }: { status: LeadCellPerson["status"] }) {
	if (status === "confirmed")
		return (
			<span className="text-emerald-600 dark:text-emerald-400" title="Accepted">
				✓
			</span>
		);
	if (status === "declined")
		return (
			<span className="text-destructive" title="Can't serve">
				✕
			</span>
		);
	return (
		<span className="text-amber-600 dark:text-amber-400" title="Waiting">
			?
		</span>
	);
}

export default async function MyTeamPage({
	searchParams,
}: {
	searchParams: Promise<{ team?: string; weeks?: string; msg?: string }>;
}) {
	const user = await getCurrentUser();
	const sp = await searchParams;
	const led = await myLedTeams(user);
	const header = (
		<>
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Serving
				</h1>
				<p className="text-muted-foreground text-sm">
					Schedule your team. Tap a box to pick who serves.
				</p>
			</header>
			<ServingTabs active="team" showJoin={can(user, "serve.self")} showTeam />
		</>
	);
	if (!led.length) {
		return (
			<main className="flex flex-col gap-5">
				{header}
				<div className="hc-card flex flex-col items-center gap-3 px-6 py-12 text-center">
					<UsersRound className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-bold font-heading">You don't lead a team yet</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						When the church makes you a team leader, you can schedule your team
						here.
					</p>
				</div>
			</main>
		);
	}
	const team = led.find((t) => t.id === sp.team) ?? led[0];
	const weeks = LEAD_WEEK_CHOICES.find((w) => String(w) === sp.weeks) ?? 4;
	const m = await getLeadMatrix(user, team.id, weeks);
	const q = (t: string, w: number) =>
		`/my/serving/team?team=${t}${w === 4 ? "" : `&weeks=${w}`}`;
	return (
		<main className="flex flex-col gap-5">
			{header}
			<Notices msg={sp.msg} />
			{led.length > 1 ? (
				<div className="flex flex-wrap gap-2">
					{led.map((t) => (
						<Link
							key={t.id}
							href={q(t.id, weeks)}
							aria-current={t.id === team.id ? "page" : undefined}
							className={`rounded-full border px-3 py-1 font-medium text-sm ${
								t.id === team.id
									? "border-hc-teal bg-hc-teal text-white"
									: "border-border"
							}`}
						>
							{t.name}
						</Link>
					))}
				</div>
			) : null}
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="flex-1 font-bold font-heading text-xl">{team.name}</h2>
				<nav className="flex gap-1 text-sm" aria-label="Weeks">
					{LEAD_WEEK_CHOICES.map((w) => (
						<Link
							key={w}
							href={q(team.id, w)}
							aria-current={w === weeks ? "page" : undefined}
							className={`rounded-full px-3 py-1 ${
								w === weeks
									? "bg-black/10 font-semibold dark:bg-white/20"
									: "text-muted-foreground"
							}`}
						>
							{w} weeks
						</Link>
					))}
				</nav>
			</div>
			{!m?.positions.length ? (
				<p className="hc-card p-4 text-sm">
					This team has no positions yet. Ask the church office to add some.
				</p>
			) : !m.plans.length ? (
				<p className="hc-card p-4 text-sm">
					No services coming up for this team yet.
				</p>
			) : (
				<div className="hc-card overflow-x-auto p-0">
					<table className="w-full border-collapse text-sm">
						<thead>
							<tr>
								<th
									scope="col"
									className="sticky left-0 z-10 bg-inherit p-2 text-left font-semibold"
								>
									<span className="sr-only">Position</span>
								</th>
								{m.plans.map((p) => (
									<th
										key={p.id}
										scope="col"
										className="min-w-28 p-2 text-left align-bottom font-semibold"
									>
										<Link
											href={`/my/serving/team/${p.id}?team=${team.id}`}
											className="hover:underline"
										>
											<span className="block">{p.short}</span>
											<span className="block truncate font-normal text-muted-foreground text-xs">
												{p.title}
											</span>
										</Link>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{m.positions.map((pos) => (
								<tr key={pos.id} className="border-border border-t">
									<th
										scope="row"
										className="sticky left-0 z-10 bg-white p-2 text-left font-medium dark:bg-black"
									>
										{pos.name}
									</th>
									{m.plans.map((p) => {
										const c = m.cells[`${p.id}:${pos.id}`];
										return (
											<td key={p.id} className="p-1 align-top">
												<Link
													href={`/my/serving/team/${p.id}?team=${team.id}`}
													className={`flex min-h-12 flex-col gap-0.5 rounded-xl p-2 ${
														c && c.open > 0
															? "border border-hc-teal/60 border-dashed"
															: "bg-black/5 dark:bg-white/10"
													}`}
													aria-label={`${pos.name}, ${p.when}`}
												>
													{c?.people.map((person, i) => (
														<span
															// biome-ignore lint/suspicious/noArrayIndexKey: names can repeat
															key={i}
															className={`flex items-center gap-1 ${
																person.status === "declined"
																	? "text-muted-foreground line-through"
																	: ""
															}`}
														>
															<StatusMark status={person.status} />
															<span className="truncate">{person.name}</span>
														</span>
													))}
													{c && c.open > 0 ? (
														<span className="font-semibold text-hc-accent text-xs">
															{c.open} open
														</span>
													) : null}
												</Link>
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			<p className="text-muted-foreground text-xs">
				✓ accepted · ? waiting · ✕ can't serve
			</p>
		</main>
	);
}
