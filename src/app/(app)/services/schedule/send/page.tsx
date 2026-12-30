// Send "you're scheduled" notices (docs/07 § 146): everyone in the weeks on
// the matrix who hasn't been sent theirs or hasn't answered yet. Optional
// note, then one email + app notification each to accept or decline.
import { Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { churchTodayKey } from "@/modules/groups/queries";
import { getScheduleMatrix } from "@/modules/scheduling/matrix";
import {
	matrixQuery,
	parseMatrixParams,
	type RawMatrixParams,
} from "@/modules/scheduling/matrix-params";
import { sendScheduleNoticesFormAction } from "@/modules/scheduling/notice-actions";
import {
	listNoticeTargets,
	NOTE_MAX,
	type NoticeRow,
} from "@/modules/scheduling/notices";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Send to the team" };

export default async function SendNoticesPage({
	searchParams,
}: {
	searchParams: Promise<RawMatrixParams & { msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.assign") && !(user.ledTeamIds?.length ?? 0))
		notFound();
	const sp = await searchParams;
	const params = parseMatrixParams(sp, await churchTodayKey());
	const m = await getScheduleMatrix(user, params);
	const query = matrixQuery({ ...params, typeId: m.typeId });
	const back = `/services/schedule${query ? `?${query}` : ""}`;
	const planIds = m.plans.map((p) => p.id);
	const rows = await listNoticeTargets(user, planIds);
	const people = new Set(rows.map((r) => r.name)).size;
	const notSent = rows.filter((r) => r.notSent).length;

	const groups = new Map<string, NoticeRow[]>();
	for (const r of rows)
		groups.set(r.planId, [...(groups.get(r.planId) ?? []), r]);

	return (
		<main className="flex w-full max-w-3xl flex-col gap-5">
			<PageHeader
				back={{ href: back, label: "Scheduler" }}
				title="Send to the team"
				description="Everyone below gets an email and an app notification asking them to accept or decline. People who already said yes or no aren't included."
			/>
			{sp.msg ? (
				<p className="rounded-2xl bg-hc-coral/10 p-4 text-sm" role="alert">
					{sp.msg}
				</p>
			) : null}

			{rows.length === 0 ? (
				<div className="flex flex-col items-start gap-3 rounded-[28px] border bg-card p-6">
					<p className="font-semibold">
						Everyone in these weeks has been sent their schedule.
					</p>
					<Link
						href={back}
						className="inline-flex h-11 items-center rounded-full border px-5 font-semibold text-sm hover:bg-muted"
					>
						Back to the scheduler
					</Link>
				</div>
			) : (
				<form
					action={sendScheduleNoticesFormAction}
					className="flex flex-col gap-5"
				>
					<input type="hidden" name="back" value={back} />
					{planIds.map((id) => (
						<input key={id} type="hidden" name="planId" value={id} />
					))}

					<section className="flex flex-col gap-4 rounded-[28px] border bg-card p-5">
						<h2 className="font-bold font-heading text-lg">
							{rows.length} {rows.length === 1 ? "spot" : "spots"} · {people}{" "}
							{people === 1 ? "person" : "people"}
							{notSent && notSent < rows.length
								? ` · ${notSent} not sent yet, ${rows.length - notSent} reminders`
								: ""}
						</h2>
						{[...groups.values()].map((list) => {
							const first = list[0] as NoticeRow;
							return (
								<div key={first.planId} className="flex flex-col gap-1">
									<p className="font-semibold text-sm">
										{formatInCampusTz(first.startsAt, first.timezone, "long")} ·{" "}
										{first.planTitle}
									</p>
									<ul className="flex flex-col divide-y divide-border rounded-2xl border">
										{list.map((r) => (
											<li
												key={r.assignmentId}
												className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
											>
												<span className="min-w-0">
													<span className="font-medium">{r.name}</span>{" "}
													<span className="text-muted-foreground">
														{r.positionName}
														{r.teamName ? ` · ${r.teamName}` : ""}
													</span>
												</span>
												<span
													className={`rounded-full px-2.5 py-0.5 font-semibold text-xs ${r.notSent ? "bg-muted text-foreground" : "bg-hc-sun/30 text-foreground"}`}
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

					<section className="flex flex-col gap-2 rounded-[28px] border bg-card p-5">
						<label htmlFor="note" className="font-bold font-heading text-lg">
							Add a note (optional)
						</label>
						<p className="text-muted-foreground text-sm">
							It goes in the email, under the date and position.
						</p>
						<textarea
							id="note"
							name="note"
							rows={3}
							maxLength={NOTE_MAX}
							placeholder="e.g. Christmas Eve, please be here by 5 for rehearsal."
							className="w-full rounded-2xl border border-input bg-transparent px-4 py-3 text-base"
						/>
					</section>

					<div className="flex flex-wrap gap-3">
						<Button type="submit" size="lg">
							<Mail className="size-4" aria-hidden="true" />
							Send to {people} {people === 1 ? "person" : "people"}
						</Button>
						<Link
							href={back}
							className="inline-flex h-11 items-center rounded-full border px-5 font-semibold text-sm hover:bg-muted"
						>
							Cancel
						</Link>
					</div>
				</form>
			)}
		</main>
	);
}
