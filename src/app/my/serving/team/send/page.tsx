// Congregation app — Serving › Leaders › Send (docs/07 § 153). Everyone on
// this team in the weeks on the grid who hasn't been sent their spot, or
// hasn't answered yet. Optional note, then one email + app notification
// each to accept or decline. Same rules as the leader app's Send page.
import { Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { sendScheduleNoticesFormAction } from "@/modules/scheduling/notice-actions";
import {
	listNoticeTargets,
	NOTE_MAX,
	type NoticeRow,
} from "@/modules/scheduling/notices";
import {
	getLeadMatrix,
	LEAD_WEEK_CHOICES,
} from "@/modules/scheduling/team-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Send to the team" };

export default async function LeadSendPage({
	searchParams,
}: {
	searchParams: Promise<{ team?: string; weeks?: string; msg?: string }>;
}) {
	const sp = await searchParams;
	if (!sp.team) notFound();
	const user = await getCurrentUser();
	const weeks = LEAD_WEEK_CHOICES.find((w) => String(w) === sp.weeks) ?? 4;
	const m = await getLeadMatrix(user, sp.team, weeks);
	if (!m) notFound();
	const q = new URLSearchParams({ team: m.team.id });
	if (weeks !== 4) q.set("weeks", String(weeks));
	const back = `/my/serving/team?${q}`;
	const planIds = m.plans.map((p) => p.id);
	const rows = await listNoticeTargets(user, planIds, new Date(), m.team.id);
	const people = new Set(rows.map((r) => r.assignmentId)).size;
	const groups = new Map<string, NoticeRow[]>();
	for (const r of rows)
		groups.set(r.planId, [...(groups.get(r.planId) ?? []), r]);

	return (
		<main className="flex flex-col gap-5">
			<BackLink href={back}>{m.team.name}</BackLink>
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Send to the team
				</h1>
				<p className="text-muted-foreground text-sm">
					Everyone below gets an email and an app notification asking them to
					accept or decline. People who already said yes or no aren't included.
				</p>
			</header>
			{sp.msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{sp.msg}
				</p>
			) : null}
			{rows.length === 0 ? (
				<div className="hc-card flex flex-col items-start gap-3 p-5">
					<p className="font-semibold">
						Everyone in these weeks has been sent their spot.
					</p>
					<Link
						href={back}
						className="inline-flex h-11 items-center rounded-full border border-border px-5 font-semibold text-sm"
					>
						Back to the schedule
					</Link>
				</div>
			) : (
				<form
					action={sendScheduleNoticesFormAction}
					className="flex flex-col gap-4"
				>
					<input type="hidden" name="back" value={back} />
					<input type="hidden" name="teamId" value={m.team.id} />
					{planIds.map((id) => (
						<input key={id} type="hidden" name="planId" value={id} />
					))}
					<section className="hc-card flex flex-col gap-4 p-4">
						{[...groups.values()].map((list) => {
							const first = list[0] as NoticeRow;
							return (
								<div key={first.planId} className="flex flex-col gap-1">
									<p className="font-semibold text-sm">
										{formatInCampusTz(first.startsAt, first.timezone, "long")}
									</p>
									<ul className="flex flex-col divide-y divide-border">
										{list.map((r) => (
											<li
												key={r.assignmentId}
												className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
											>
												<span className="min-w-0">
													<span className="font-medium">{r.name}</span>{" "}
													<span className="text-muted-foreground">
														{r.positionName}
													</span>
												</span>
												<span
													className={`rounded-full px-2.5 py-0.5 font-semibold text-xs ${r.notSent ? "bg-black/5 dark:bg-white/10" : "bg-hc-sun/30"}`}
												>
													{r.notSent ? "Not sent" : "Reminder"}
												</span>
											</li>
										))}
									</ul>
								</div>
							);
						})}
					</section>
					<label
						htmlFor="lead-note"
						className="hc-card flex flex-col gap-2 p-4 font-semibold"
					>
						Add a note (optional)
						<textarea
							id="lead-note"
							name="note"
							rows={3}
							maxLength={NOTE_MAX}
							placeholder="e.g. Please be here by 8 for rehearsal."
							className="w-full rounded-2xl border border-input bg-transparent px-4 py-3 font-normal text-base"
						/>
					</label>
					<div className="flex flex-wrap gap-3">
						<Button type="submit" size="lg">
							<Mail className="size-4" aria-hidden="true" />
							Send to {people} {people === 1 ? "spot" : "spots"}
						</Button>
						<Link
							href={back}
							className="inline-flex h-11 items-center rounded-full border border-border px-5 font-semibold text-sm"
						>
							Cancel
						</Link>
					</div>
				</form>
			)}
		</main>
	);
}
