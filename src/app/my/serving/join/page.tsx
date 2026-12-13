// Congregation app — ask to join a serve team (docs/07 § 61). A team leader
// approves or declines; approved people are added to that team.

import { Check, Clock } from "lucide-react";
import type { Metadata } from "next";
import { ServingIcon } from "@/components/brand/tab-icons";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Notices } from "@/modules/congregation/components/notices";
import { ServingTabs } from "@/modules/congregation/components/serving-tabs";
import { NOTE_MAX } from "@/modules/scheduling/request-rules";
import {
	requestToServeFormAction,
	withdrawServeRequestFormAction,
} from "@/modules/scheduling/requests-actions";
import { getMyServeOverview } from "@/modules/scheduling/requests-queries";
import { myLedTeams } from "@/modules/scheduling/team-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join a serve team" };

export default async function JoinServeTeamPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	const sp = await searchParams;
	const here = "/my/serving/join";
	const led = await myLedTeams(user);
	const header = (
		<>
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Serving
				</h1>
				<p className="text-muted-foreground text-sm">
					Pick where you'd like to help. A team leader will look at your request
					and let you know.
				</p>
			</header>
			<ServingTabs active="join" showJoin showTeam={led.length > 0} />
		</>
	);
	if (!can(user, "serve.self")) {
		return (
			<main className="flex flex-col gap-5">
				{header}
				<p className="hc-card p-4 text-sm">
					Your account isn't linked to a church record yet. Ask the church
					office to connect it.
				</p>
			</main>
		);
	}
	const o = await getMyServeOverview(user);
	return (
		<main className="flex flex-col gap-5">
			{header}
			<Notices done={sp.done} msg={sp.msg} />
			{!o.canAsk ? (
				<p className="hc-card p-4 text-sm">
					Signing up in the app is for adults. If you'd like to serve, ask a
					team leader — they can add you.
				</p>
			) : null}
			{o.teams.length === 0 ? (
				<div className="hc-card flex flex-col items-center gap-3 px-6 py-12 text-center">
					<ServingIcon className="size-8 text-hc-teal" />
					<p className="font-bold font-heading">No teams to join right now</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						Check back soon, or let the church office know you'd like to serve.
					</p>
				</div>
			) : (
				o.teams.map((t) => (
					<section key={t.id} className="hc-card flex flex-col gap-3 p-4">
						<div>
							<h2 className="font-bold font-heading text-lg">{t.name}</h2>
							{t.description ? (
								<p className="text-muted-foreground text-sm">{t.description}</p>
							) : null}
						</div>
						<ul className="flex flex-col divide-y">
							{t.positions.map((p) => (
								<li key={p.id} className="flex flex-col gap-2 py-3 first:pt-0">
									<div className="flex items-center gap-2">
										<span className="flex-1 font-semibold">{p.name}</span>
										{p.state === "on_team" ? (
											<span className="flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 text-xs dark:text-emerald-400">
												<Check className="size-3.5" aria-hidden="true" />
												You're on this team
											</span>
										) : null}
										{p.state === "pending" ? (
											<span className="flex items-center gap-1 rounded-md bg-hc-sun/25 px-2 py-0.5 font-semibold text-amber-700 text-xs dark:text-hc-sun">
												<Clock className="size-3.5" aria-hidden="true" />
												Waiting for a leader
											</span>
										) : null}
									</div>
									{p.state === "pending" && p.requestId ? (
										<form action={withdrawServeRequestFormAction}>
											<input type="hidden" name="id" value={p.requestId} />
											<input type="hidden" name="back" value={here} />
											<Button
												type="submit"
												size="sm"
												variant="ghost"
												className="h-7 rounded-xl px-2 text-muted-foreground text-xs"
											>
												Withdraw my request
											</Button>
										</form>
									) : null}
									{p.state === "can_ask" && o.canAsk ? (
										<details className="group">
											<summary className="inline-flex h-11 cursor-pointer list-none items-center rounded-full border px-4 font-medium text-base group-open:hidden [&::-webkit-details-marker]:hidden">
												I'd like to serve here
											</summary>
											<form
												action={requestToServeFormAction}
												className="flex flex-col gap-2"
											>
												<input type="hidden" name="positionId" value={p.id} />
												<input type="hidden" name="back" value={here} />
												<label
													htmlFor={`note-${p.id}`}
													className="text-muted-foreground text-sm"
												>
													Anything a leader should know? (optional)
												</label>
												<textarea
													id={`note-${p.id}`}
													name="note"
													rows={2}
													maxLength={NOTE_MAX}
													placeholder="e.g. I played guitar at my last church."
													className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
												/>
												<Button type="submit" className="self-start rounded-xl">
													Send request
												</Button>
											</form>
										</details>
									) : null}
								</li>
							))}
						</ul>
					</section>
				))
			)}
		</main>
	);
}
