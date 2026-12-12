// Dates & counts for one event (docs/07 §§ 68, 72): every Sunday plan /
// calendar date / counted date, newest first, with its total. Tap one to
// count. Staff can add a date by hand (folded away at the bottom).

import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import {
	canCountAnyDate,
	getCheckinEvent,
	headcountResource,
	listSessionsForEvent,
} from "@/modules/attendance/queries";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Check-ins" };
export const dynamic = "force-dynamic";

export default async function CheckinEventPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string; days?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const e = await getCheckinEvent(user, id).catch(() => null);
	if (!e) notFound();
	const days = sp.days === "730" ? 730 : sp.days === "365" ? 365 : 120;
	const [rows, { timezone }, resource] = await Promise.all([
		listSessionsForEvent(user, id, days),
		getChurchPlace(),
		headcountResource(id),
	]);
	const canCount = can(user, "attendance.count", resource) && !e.archived;
	const byHand = canCountAnyDate(user);
	const now = Date.now();
	const today = new Date().toLocaleDateString("en-CA", { timeZone: timezone });

	return (
		<div className="flex flex-col gap-4">
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			<section className="overflow-hidden rounded-2xl border bg-card">
				{rows.length ? (
					<ul className="divide-y">
						{rows.map((r) => {
							const future = r.startsAt.getTime() > now + 36 * 3_600_000;
							const inner = (
								<>
									<span className="w-28 shrink-0 text-sm">
										<span className="block font-semibold">
											{formatInCampusTz(r.startsAt, timezone, "date")}
										</span>
										<span className="block text-muted-foreground text-xs">
											{formatInCampusTz(r.startsAt, timezone, "time")}
										</span>
									</span>
									<span className="min-w-0 flex-1 truncate text-muted-foreground text-sm">
										{r.title ?? ""}
										{r.note ? ` · ${r.note}` : ""}
									</span>
									<span className="text-right">
										{r.total !== null ? (
											<span className="font-bold text-lg tabular-nums">
												{r.total}
											</span>
										) : future ? (
											<span className="text-muted-foreground text-xs">
												Upcoming
											</span>
										) : canCount ? (
											<span className="rounded-full bg-hc-teal/15 px-3 py-1 font-semibold text-hc-accent text-sm">
												Enter count
											</span>
										) : (
											<span className="text-muted-foreground text-xs">
												Not counted
											</span>
										)}
									</span>
								</>
							);
							return (
								<li key={r.key}>
									{canCount && !future ? (
										<Link
											href={`/checkins/${id}/sessions/${r.key}`}
											className="flex items-center gap-3 p-3 hover:bg-muted/40"
										>
											{inner}
											<ChevronRight
												className="size-4 text-muted-foreground"
												aria-hidden="true"
											/>
										</Link>
									) : (
										<div className="flex items-center gap-3 p-3">{inner}</div>
									)}
								</li>
							);
						})}
					</ul>
				) : (
					<p className="p-8 text-center text-muted-foreground text-sm">
						No dates yet.{" "}
						{e.serviceTypeName
							? `Plans in Services → ${e.serviceTypeName} show up here.`
							: "Use “Add a date by hand” below."}
					</p>
				)}
			</section>
			{canCount && byHand ? (
				<details className="rounded-2xl border bg-card p-3 text-sm">
					<summary className="cursor-pointer text-muted-foreground">
						Add a date by hand
					</summary>
					<form
						action={`/checkins/${id}/sessions/new`}
						className="mt-3 flex flex-wrap items-end gap-2"
					>
						<label className="flex flex-col gap-1 text-xs">
							Date
							<input
								type="date"
								name="day"
								max={today}
								defaultValue={today}
								required
								className={fieldCls}
							/>
						</label>
						<label className="flex flex-col gap-1 text-xs">
							Time
							<input
								type="time"
								name="time"
								defaultValue={e.defaultTime ?? "10:00"}
								required
								className={fieldCls}
							/>
						</label>
						<Button type="submit" size="sm" variant="outline">
							Count
						</Button>
					</form>
				</details>
			) : null}
			<p className="text-muted-foreground text-sm">
				Showing the last{" "}
				{days === 120 ? "4 months" : days === 365 ? "year" : "2 years"}.{" "}
				{days < 730 ? (
					<Link
						href={`/checkins/${id}?days=${days === 120 ? 365 : 730}`}
						className="text-hc-accent hover:underline"
					>
						Show more
					</Link>
				) : null}
			</p>
		</div>
	);
}
