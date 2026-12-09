import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { inkOn } from "@/modules/calendar/colors";
import { eventHref } from "@/modules/calendar/components/month-grid";
import { addDays, dayOf, dayTitle, startOfDay } from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	getResource,
	listRoomBookings,
} from "@/modules/calendar/rooms/queries";
import { describeTiming } from "@/modules/calendar/timing";

export const metadata: Metadata = { title: "Room schedule" };
export const dynamic = "force-dynamic";

const WEEKS = 8;

export default async function RoomPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "calendar.view")) notFound();
	const { id } = await params;
	const room = await getResource(user, id);
	if (!room) notFound();
	const { timezone } = await getChurchPlace();
	const today = dayOf(new Date(), timezone);
	const bookings = await listRoomBookings(
		user,
		id,
		startOfDay(today, timezone),
		startOfDay(addDays(today, WEEKS * 7), timezone),
	);
	const byDay = new Map<string, typeof bookings>();
	for (const b of bookings) {
		const d =
			dayOf(b.startsAt, timezone) < today ? today : dayOf(b.startsAt, timezone);
		byDay.set(d, [...(byDay.get(d) ?? []), b]);
	}

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/calendar/rooms"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Rooms &amp; equipment
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">{room.name}</h1>
				<p className="flex flex-wrap items-center gap-2 text-muted-foreground text-sm">
					{room.kind === "room" ? "Room" : "Equipment"}
					{room.capacity ? (
						<span className="flex items-center gap-1">
							· <Users className="size-3.5" aria-hidden="true" /> holds{" "}
							{room.capacity}
						</span>
					) : null}
					{room.isActive ? null : <span>· archived</span>}
				</p>
				{room.notes ? <p className="mt-1 text-sm">{room.notes}</p> : null}
			</div>
			<section className="overflow-hidden rounded-3xl bg-hc-sand text-hc-deep shadow-lg">
				<h2 className="border-hc-deep/10 border-b px-5 py-3 font-extrabold font-heading text-hc-teal-dark text-xs uppercase tracking-[0.18em]">
					Booked — next {WEEKS} weeks
				</h2>
				{byDay.size === 0 ? (
					<p className="px-5 py-6 text-hc-deep/70 text-sm">
						Nothing booked. It's free.
					</p>
				) : (
					<ol className="divide-y divide-hc-deep/10">
						{[...byDay].map(([d, list]) => (
							<li key={d} className="px-5 py-3">
								<p className="font-bold font-heading text-sm">{dayTitle(d)}</p>
								<ul className="mt-2 flex flex-col gap-1.5">
									{list.map((b) => (
										<li key={b.eventId}>
											<Link
												href={eventHref({
													id: b.eventId,
													servicePlanId: b.servicePlanId,
												})}
												className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-hc-deep/5"
											>
												<span
													aria-hidden="true"
													className="h-8 w-1.5 shrink-0 rounded-full"
													style={{ background: b.color }}
												/>
												<span className="min-w-0 flex-1">
													<span className="block truncate font-semibold text-sm">
														{b.name}
													</span>
													<span className="block text-hc-deep/70 text-xs">
														{describeTiming(b, timezone)}
													</span>
												</span>
												{b.pending ? (
													<span
														className="rounded-full px-2 py-0.5 font-semibold text-xs"
														style={{
															background: "#F5B841",
															color: inkOn("#F5B841"),
														}}
													>
														Pending
													</span>
												) : null}
											</Link>
										</li>
									))}
								</ul>
							</li>
						))}
					</ol>
				)}
			</section>
		</main>
	);
}
