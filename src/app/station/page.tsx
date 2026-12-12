// Pick which check-in this iPad runs (docs/07 § 69).
import Link from "next/link";
import { redirect } from "next/navigation";
import { HcMark } from "@/components/brand/hc-mark";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { stationEvents } from "@/modules/attendance/checkin";

export default async function StationPickPage() {
	const user = await getCurrentUser();
	const events = await stationEvents(user);
	if (events.length === 1 && events[0]) redirect(`/station/${events[0].id}`);
	return (
		<main className="mx-auto flex max-w-lg flex-col gap-6 px-4 py-10">
			<div className="flex items-center gap-3">
				<HcMark className="h-8 w-auto text-hc-accent" title="" />
				<h1 className="font-bold font-heading text-2xl">Kids check-in</h1>
			</div>
			{events.length === 0 ? (
				<p className="rounded-2xl border bg-card p-5 text-muted-foreground">
					No check-in has rooms yet.{" "}
					{can(user, "attendance.manage")
						? "Add rooms in Check-ins → an event → Settings."
						: "Ask staff to add rooms."}
				</p>
			) : (
				<ul className="flex flex-col gap-3">
					{events.map((e) => (
						<li key={e.id}>
							<Link
								href={`/station/${e.id}`}
								className="flex items-center justify-between rounded-2xl border bg-card p-5 font-semibold text-lg hover:bg-muted/50"
							>
								{e.name}
								<span className="text-muted-foreground text-sm">
									{e.rooms} {e.rooms === 1 ? "room" : "rooms"}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
			<Link
				href="/checkins"
				className="text-muted-foreground text-sm underline"
			>
				← Back to the leader app
			</Link>
		</main>
	);
}
