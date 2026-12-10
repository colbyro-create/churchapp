// Group → Attendance report (leader app, docs/07 § 39).

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { getAttendanceReport } from "@/modules/groups/event-queries";

export const metadata: Metadata = { title: "Group attendance" };
export const dynamic = "force-dynamic";

function Stat({ label, value }: { label: string; value: string }) {
	return (
		<div className="rounded-3xl border border-border bg-card p-4">
			<p className="font-extrabold font-heading text-3xl">{value}</p>
			<p className="text-muted-foreground text-sm">{label}</p>
		</div>
	);
}

export default async function GroupAttendancePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const r = await getAttendanceReport(user, id);
	if (!r) notFound();
	const { timezone } = await getChurchPlace();
	if (r.events.length === 0) {
		return (
			<div className="flex flex-col gap-3">
				<h2 className="font-extrabold font-heading text-xl">Attendance</h2>
				<p className="text-muted-foreground text-sm">
					No attendance yet. Open a past meeting under Events and tick who came.
				</p>
			</div>
		);
	}
	const max = Math.max(1, ...r.events.map((e) => e.present + e.visitors));
	return (
		<div className="flex flex-col gap-4">
			<h2 className="font-extrabold font-heading text-xl">Attendance</h2>
			<div className="grid grid-cols-2 gap-3">
				<Stat
					label="Average attendance (incl. visitors)"
					value={String(r.averagePresent ?? "—")}
				/>
				<Stat
					label="Average share of members who came"
					value={r.averageRate === null ? "—" : `${r.averageRate}%`}
				/>
			</div>
			<section className="rounded-3xl border border-border bg-card p-4">
				<h3 className="mb-3 font-bold font-heading">
					{r.events.length === 1
						? "Last meeting"
						: `Last ${r.events.length} meetings`}
				</h3>
				<ul className="flex flex-col gap-2">
					{r.events.map((e) => (
						<li key={e.id}>
							<Link
								href={`/groups/${id}/events/${e.id}`}
								className="flex items-center gap-3 text-sm hover:opacity-80"
							>
								<span className="w-24 shrink-0 text-muted-foreground">
									{formatInCampusTz(e.startsAt, timezone, "date")}
								</span>
								<span
									className="flex h-5 flex-1 overflow-hidden rounded-md bg-muted"
									aria-hidden
								>
									<span
										className="h-full bg-hc-teal"
										style={{ width: `${(e.present / max) * 100}%` }}
									/>
									<span
										className="ml-0.5 h-full bg-hc-sun"
										style={{ width: `${(e.visitors / max) * 100}%` }}
									/>
								</span>
								<span className="w-28 shrink-0 text-right">
									{e.present} came{e.visitors ? ` +${e.visitors}` : ""}
								</span>
							</Link>
						</li>
					))}
				</ul>
				<p className="mt-3 flex gap-4 text-muted-foreground text-xs">
					<span className="flex items-center gap-1">
						<span className="size-2.5 rounded-sm bg-hc-teal" /> Members
					</span>
					<span className="flex items-center gap-1">
						<span className="size-2.5 rounded-sm bg-hc-sun" /> Visitors
					</span>
				</p>
			</section>
			<section className="rounded-3xl border border-border bg-card p-4">
				<h3 className="mb-1 font-bold font-heading">By person</h3>
				<p className="mb-2 text-muted-foreground text-xs">
					Fewest first, so you can check in on people you haven&apos;t seen.
				</p>
				<ul className="flex flex-col divide-y divide-border text-sm">
					{r.people.map((p) => (
						<li key={p.personId} className="flex justify-between gap-3 py-2">
							<span>{p.name}</span>
							<span className="text-muted-foreground">
								{p.of ? `${p.came} of ${p.of}` : "Not marked yet"}
							</span>
						</li>
					))}
				</ul>
				{r.hiddenChildren ? (
					<p className="mt-2 text-muted-foreground text-xs">
						Plus {r.hiddenChildren}{" "}
						{r.hiddenChildren === 1 ? "child" : "children"} (staff only).
					</p>
				) : null}
			</section>
		</div>
	);
}
