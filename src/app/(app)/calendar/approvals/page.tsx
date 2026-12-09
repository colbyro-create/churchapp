import { CalendarCheck, DoorOpen, Repeat, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { decideEventFormAction } from "@/modules/calendar/actions";
import { inkOn } from "@/modules/calendar/colors";
import {
	getChurchPlace,
	listPendingApprovals,
} from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";

export const metadata: Metadata = { title: "Approvals" };
export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
	const user = await getCurrentUser();
	if (!can(user, "event.approve")) notFound();
	const rows = await listPendingApprovals(user);
	const { timezone } = await getChurchPlace();

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/calendar"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Calendar
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Approvals</h1>
				<p className="text-muted-foreground text-sm">
					Events waiting for a yes. They show on the calendar as striped
					&ldquo;Pending&rdquo; until you decide, and never on share images.
					Approving a repeating event approves every date.
				</p>
			</div>
			{rows.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-3xl border border-border bg-card p-8 text-center">
					<CalendarCheck className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-semibold">All caught up</p>
					<p className="text-muted-foreground text-sm">
						Nothing is waiting for approval.
					</p>
				</div>
			) : (
				<ul className="flex flex-col gap-3">
					{rows.map((r) => (
						<li
							key={r.id}
							className="overflow-hidden rounded-3xl border border-border bg-card"
						>
							<div
								className="px-4 py-2 font-bold font-heading text-xs uppercase tracking-widest"
								style={{ background: r.color, color: inkOn(r.color) }}
							>
								{r.calendarName}
							</div>
							<div className="flex flex-col gap-2 p-4">
								<Link
									href={`/calendar/events/${r.id}`}
									className="font-bold font-heading text-lg leading-tight hover:underline"
								>
									{r.name}
								</Link>
								<p className="text-sm">
									{formatInCampusTz(r.startsAt, timezone, "long").replace(
										/ at .*/,
										"",
									)}{" "}
									· {describeTiming(r, timezone)}
								</p>
								<div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-sm">
									<span className="flex items-center gap-1.5">
										<UserRound className="size-4" aria-hidden="true" />
										{r.requestedBy}
									</span>
									{r.count > 1 ? (
										<span className="flex items-center gap-1.5">
											<Repeat className="size-4" aria-hidden="true" />
											{r.count} dates
										</span>
									) : null}
									{r.rooms.length ? (
										<span className="flex items-center gap-1.5">
											<DoorOpen className="size-4" aria-hidden="true" />
											{r.rooms.join(", ")}
										</span>
									) : null}
								</div>
								<div className="mt-1 flex flex-wrap items-start gap-2">
									<form action={decideEventFormAction}>
										<input type="hidden" name="id" value={r.id} />
										<input type="hidden" name="decision" value="approve" />
										<Button type="submit">
											Approve{r.count > 1 ? ` all ${r.count}` : ""}
										</Button>
									</form>
									<details className="flex-1">
										<summary className="inline-flex h-9 cursor-pointer items-center rounded-full border border-border px-4 font-medium text-sm">
											Turn down…
										</summary>
										<form
											action={decideEventFormAction}
											className="mt-2 flex flex-col gap-2"
										>
											<input type="hidden" name="id" value={r.id} />
											<input type="hidden" name="decision" value="reject" />
											<label htmlFor={`note-${r.id}`} className="text-sm">
												Reason (optional — they'll see it)
											</label>
											<Input id={`note-${r.id}`} name="note" maxLength={500} />
											<Button
												type="submit"
												variant="outline"
												className="w-fit text-destructive"
											>
												Turn down
											</Button>
										</form>
									</details>
								</div>
							</div>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
