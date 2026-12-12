// Check-ins → People (docs/07 § 73): who was checked in, how often and when
// last — kids and youth. Admins + staff only (children's names).

import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { CheckinsSubHeader } from "@/modules/attendance/components/sub-header";
import {
	canSeeCheckinPeople,
	checkinPeople,
	PEOPLE_RANGES,
} from "@/modules/attendance/people-report";
import { periodLabel } from "@/modules/attendance/report";
import { fieldCls } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Checked-in people" };
export const dynamic = "force-dynamic";

const ID = /^[\w-]{1,40}$/;

export default async function CheckinPeoplePage({
	searchParams,
}: {
	searchParams: Promise<{ days?: string; event?: string; q?: string }>;
}) {
	const user = await getCurrentUser();
	if (!canSeeCheckinPeople(user)) notFound();
	const sp = await searchParams;
	const range =
		PEOPLE_RANGES.find((r) => r.value === sp.days) ?? PEOPLE_RANGES[2];
	const eventId = sp.event && ID.test(sp.event) ? sp.event : null;
	const q = (sp.q ?? "").slice(0, 60);
	const data = await checkinPeople(user, {
		days: Number(range.value),
		eventId,
		q,
	});
	const href = (over: { days?: string; event?: string | null }) => {
		const p = new URLSearchParams();
		const d = over.days ?? range.value;
		if (d !== "180") p.set("days", d);
		const e = over.event === undefined ? eventId : over.event;
		if (e) p.set("event", e);
		if (q) p.set("q", q);
		const s = p.toString();
		return `/checkins/people${s ? `?${s}` : ""}`;
	};
	const newCount = data.rows.filter((r) => r.isNew).length;
	const pill = (on: boolean) =>
		`rounded-full border px-3 py-1 text-sm ${on ? "border-hc-teal bg-hc-teal/15 font-semibold" : "hover:bg-muted"}`;

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-5">
			<CheckinsSubHeader
				title="People"
				text="Kids and youth who were checked in, and how often they come."
			/>
			<div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
				<div className="flex flex-wrap gap-2">
					{PEOPLE_RANGES.map((r) => (
						<Link
							key={r.value}
							href={href({ days: r.value })}
							className={pill(r.value === range.value)}
						>
							{r.label}
						</Link>
					))}
				</div>
				{data.events.length > 1 ? (
					<div className="flex flex-wrap gap-2">
						<Link href={href({ event: null })} className={pill(!eventId)}>
							All events
						</Link>
						{data.events.map((e) => (
							<Link
								key={e.id}
								href={href({ event: e.id })}
								className={pill(eventId === e.id)}
							>
								{e.name}
							</Link>
						))}
					</div>
				) : null}
				<form className="flex gap-2" action="/checkins/people">
					{range.value !== "180" ? (
						<input type="hidden" name="days" value={range.value} />
					) : null}
					{eventId ? (
						<input type="hidden" name="event" value={eventId} />
					) : null}
					<label className="relative flex-1">
						<span className="sr-only">Find a name</span>
						<Search
							className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
							aria-hidden="true"
						/>
						<input
							name="q"
							defaultValue={q}
							placeholder="Find a name"
							className={`${fieldCls} w-full pl-9`}
						/>
					</label>
					<Button type="submit" variant="outline">
						Find
					</Button>
				</form>
			</div>

			<div className="grid grid-cols-3 gap-3">
				<div className="rounded-2xl border bg-card p-4">
					<p className="font-black font-heading text-3xl tabular-nums">
						{data.rows.length}
					</p>
					<p className="text-muted-foreground text-xs">People checked in</p>
				</div>
				<div className="rounded-2xl border bg-card p-4">
					<p className="font-black font-heading text-3xl tabular-nums">
						{newCount}
					</p>
					<p className="text-muted-foreground text-xs">First time</p>
				</div>
				<div className="rounded-2xl border bg-card p-4">
					<p className="font-black font-heading text-3xl tabular-nums">
						{data.services}
					</p>
					<p className="text-muted-foreground text-xs">Services</p>
				</div>
			</div>

			<section className="overflow-hidden rounded-2xl border bg-card">
				{data.rows.length ? (
					<table className="w-full text-sm">
						<thead>
							<tr className="border-b text-left text-muted-foreground text-xs">
								<th className="p-3 font-medium">Name</th>
								<th className="p-3 text-right font-medium">Times</th>
								<th className="hidden p-3 font-medium sm:table-cell">Room</th>
								<th className="p-3 font-medium">Last here</th>
							</tr>
						</thead>
						<tbody>
							{data.rows.map((r) => (
								<tr key={r.personId} className="border-b last:border-0">
									<td className="p-3">
										<Link
											href={`/people/${r.personId}`}
											className="font-semibold hover:underline"
										>
											{r.name}
										</Link>
										{r.isNew ? (
											<span className="ml-2 rounded-full bg-hc-teal/15 px-2 py-0.5 font-semibold text-hc-accent text-xs">
												New
											</span>
										) : null}
									</td>
									<td className="p-3 text-right tabular-nums">
										<span className="font-bold">{r.times}</span>
										<span className="text-muted-foreground">
											{" "}
											of {data.services}
										</span>
									</td>
									<td className="hidden p-3 text-muted-foreground sm:table-cell">
										{r.rooms.join(", ")}
									</td>
									<td className="p-3 text-muted-foreground">
										{periodLabel(r.lastDay, "day")}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<p className="p-8 text-center text-muted-foreground text-sm">
						{q
							? `Nobody named “${q}” was checked in.`
							: "Nobody was checked in during these dates."}
					</p>
				)}
			</section>
		</main>
	);
}
