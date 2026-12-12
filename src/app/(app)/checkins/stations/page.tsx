// Check-ins → Stations (docs/07 § 73): the iPads that check kids in, what
// they open to and how they print. Launch one to start checking in.

import { MonitorSmartphone, Pencil, Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { StationFields } from "@/modules/attendance/components/station-fields";
import { CheckinsSubHeader } from "@/modules/attendance/components/sub-header";
import { stockFor } from "@/modules/attendance/label-rules";
import { listCheckinEvents } from "@/modules/attendance/queries";
import {
	launchStationFormAction,
	saveStationFormAction,
} from "@/modules/attendance/station-actions";
import { listStations } from "@/modules/attendance/stations";
import { getChurchPlace } from "@/modules/calendar/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Stations" };
export const dynamic = "force-dynamic";

export default async function StationsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	const manage = can(user, "attendance.manage");
	const run = can(user, "checkin.run");
	if (!manage && !run) notFound();
	const sp = await searchParams;
	const [stations, events, { timezone }] = await Promise.all([
		listStations(user),
		listCheckinEvents(user),
		getChurchPlace(),
	]);
	const kidsEvents = events.map((e) => ({ id: e.id, name: e.name }));

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-5">
			<CheckinsSubHeader
				title="Stations"
				text="The iPads that check kids in. Tap Launch on the iPad you're holding."
			/>
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />

			<section className="overflow-hidden rounded-2xl border bg-card">
				{stations.length ? (
					<ul className="divide-y">
						{stations.map((s) => {
							const stock = stockFor(s.labelStock);
							return (
								<li
									key={s.id}
									className="flex flex-wrap items-center gap-3 p-4"
								>
									<MonitorSmartphone
										className="size-6 shrink-0 text-hc-accent"
										aria-hidden="true"
									/>
									<div className="min-w-0 flex-1">
										<p className="font-semibold">{s.name}</p>
										<p className="text-muted-foreground text-sm">
											{s.eventName ?? "Choose an event each time"} ·{" "}
											{s.printMode === "off"
												? "No printing"
												: `Prints to ${stock.label}`}
										</p>
										<p className="text-muted-foreground text-xs">
											{s.lastUsedAt
												? `Last used ${formatInCampusTz(s.lastUsedAt, timezone, "date")}`
												: "Not used yet"}
										</p>
									</div>
									{manage ? (
										<Button asChild size="sm" variant="outline">
											<Link
												href={`/checkins/stations/${s.id}`}
												aria-label={`Change ${s.name}`}
											>
												<Pencil className="size-4" aria-hidden="true" />
												Change
											</Link>
										</Button>
									) : null}
									{run ? (
										<form action={launchStationFormAction}>
											<input type="hidden" name="id" value={s.id} />
											<Button type="submit" size="sm">
												Launch
											</Button>
										</form>
									) : null}
								</li>
							);
						})}
					</ul>
				) : (
					<p className="p-8 text-center text-muted-foreground text-sm">
						No stations yet.{" "}
						{manage ? "Add one below for each iPad at the kids desk." : ""}
					</p>
				)}
			</section>

			{manage ? (
				<details
					className="rounded-2xl border bg-card p-4"
					open={stations.length === 0}
				>
					<summary className="cursor-pointer font-semibold">
						Add a station
					</summary>
					<form
						action={saveStationFormAction}
						className="mt-4 flex flex-col gap-4"
					>
						<StationFields events={kidsEvents} />
						<Button type="submit" className="w-fit">
							Add station
						</Button>
					</form>
				</details>
			) : null}

			<section className="rounded-2xl border bg-card p-4 sm:p-5">
				<h2 className="flex items-center gap-2 font-bold font-heading text-lg">
					<Printer className="size-5 text-hc-accent" aria-hidden="true" />
					Setting up the Brother label printer
				</h2>
				<ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
					<li>
						Load a <strong>62 mm × 100 mm (DK-1202)</strong> roll. The model
						name is on a sticker on the bottom — it should start with{" "}
						<strong>QL-</strong> and end in <strong>W</strong> or{" "}
						<strong>NWB</strong> (that means it has Wi-Fi).
					</li>
					<li>
						Put the printer on the church Wi-Fi (the Wi-Fi button on the
						printer, or Brother&rsquo;s iPrint&amp;Label app). The iPad must be
						on the same Wi-Fi.
					</li>
					<li>
						On the iPad: Check-ins → Stations → <strong>Launch</strong>. Check a
						child in and tap <strong>Print tags</strong>.
					</li>
					<li>
						In the print window, pick the Brother printer and the 62 × 100 mm
						paper size. The iPad remembers it next time.
					</li>
					<li>
						No label printer yet, or a different one? Change the station&rsquo;s
						label size to <strong>Regular paper</strong> and any AirPrint
						printer works.
					</li>
				</ol>
			</section>
		</main>
	);
}
