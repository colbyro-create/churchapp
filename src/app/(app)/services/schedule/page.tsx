// Several services at once (docs/07 § 48): every position down the side,
// the next services across, who's serving and whether they've accepted.
// Tap a service to schedule it.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getScheduleMatrix } from "@/modules/scheduling/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Schedule" };

const CELL = {
	unconfirmed: "bg-muted text-foreground",
	confirmed:
		"bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
	declined:
		"bg-rose-100 text-rose-900 line-through dark:bg-rose-950 dark:text-rose-100",
} as const;
const STATUS_WORD = {
	unconfirmed: "waiting",
	confirmed: "accepted",
	declined: "declined",
} as const;

export default async function SchedulePage({
	searchParams,
}: {
	searchParams: Promise<{ weeks?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.assign")) notFound();
	const { weeks } = await searchParams;
	const count = weeks === "12" ? 12 : 6;
	const m = await getScheduleMatrix(user, count);
	return (
		<main className="mx-auto flex w-full max-w-6xl flex-col gap-5">
			<Link
				href="/services"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Services
			</Link>
			<div className="flex flex-wrap items-end gap-3">
				<div className="flex-1">
					<h1 className="font-extrabold font-heading text-2xl tracking-tight">
						Schedule
					</h1>
					<p className="text-muted-foreground text-sm">
						{m.plans.length === 1
							? "The next service."
							: `The next ${m.plans.length} services.`}{" "}
						Green = accepted, gray = waiting for a reply, red = declined, empty
						= open.
					</p>
				</div>
				<div className="flex gap-1 rounded-full border p-1 text-sm">
					{[6, 12].map((n) => (
						<Link
							key={n}
							href={
								n === 6 ? "/services/schedule" : "/services/schedule?weeks=12"
							}
							aria-current={count === n ? "page" : undefined}
							className={`rounded-full px-3 py-1 ${count === n ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
						>
							{n} services
						</Link>
					))}
				</div>
			</div>
			{m.plans.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No upcoming services.
				</p>
			) : (
				<div className="overflow-x-auto rounded-2xl border bg-card">
					<table className="w-full border-collapse text-sm">
						<thead>
							<tr>
								<th className="sticky left-0 z-10 bg-card p-2 text-left font-medium text-muted-foreground">
									Position
								</th>
								{m.plans.map((p) => (
									<th key={p.id} className="min-w-28 p-2 text-left font-medium">
										<Link
											href={`/services/${p.id}`}
											className="hover:underline"
										>
											<span className="block">
												{formatInCampusTz(p.startsAt, p.timezone, "date")}
											</span>
											<span className="block font-normal text-muted-foreground text-xs">
												{p.title}
											</span>
										</Link>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{m.teams.map((team) => (
								<Fragment key={team.name}>
									<tr>
										<th
											colSpan={m.plans.length + 1}
											className="border-t bg-muted/40 px-2 py-1.5 text-left font-semibold text-xs uppercase tracking-wide"
										>
											{team.name}
										</th>
									</tr>
									{team.positions.map((pos) => (
										<tr key={pos.id} className="border-t">
											<th className="sticky left-0 z-10 bg-card p-2 text-left font-medium">
												{pos.name}
											</th>
											{pos.cells.map((c, i) => (
												<td key={m.plans[i]?.id ?? i} className="p-1">
													<span className="flex flex-col gap-0.5">
														{c.people.map((x, k) => (
															<span
																// biome-ignore lint/suspicious/noArrayIndexKey: names can repeat ("Someone (hidden)").
																key={k}
																className={`block truncate rounded-md px-2 py-1 text-xs ${CELL[x.status]}`}
																title={`${x.name} (${STATUS_WORD[x.status]})`}
															>
																{x.name}
																<span className="sr-only">
																	{" "}
																	({STATUS_WORD[x.status]})
																</span>
															</span>
														))}
														{c.open > 0 ? (
															<span className="block rounded-md border border-dashed px-2 py-1 text-muted-foreground text-xs">
																{c.open > 1 ? `${c.open} open` : "Open"}
															</span>
														) : null}
														{c.needed === 0 && c.people.length === 0 ? (
															<span className="block px-2 py-1 text-muted-foreground/60 text-xs">
																—
															</span>
														) : null}
													</span>
												</td>
											))}
										</tr>
									))}
								</Fragment>
							))}
						</tbody>
					</table>
				</div>
			)}
		</main>
	);
}
