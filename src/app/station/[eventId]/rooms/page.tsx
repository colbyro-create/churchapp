// Station: who's in each room today (docs/07 § 69). First name + last
// initial only.
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { roomRosters } from "@/modules/attendance/checkin";
import { undoCheckinFormAction } from "@/modules/attendance/checkin-actions";
import { getChurchPlace } from "@/modules/calendar/queries";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { callParentFormAction } from "@/modules/present/live-actions";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export default async function StationRoomsPage({
	params,
	searchParams,
}: {
	params: Promise<{ eventId: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const [{ eventId }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const { rooms } = await roomRosters(user, eventId);
	const { timezone } = await getChurchPlace();
	return (
		<div className="flex flex-col gap-5">
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			<div className="grid gap-4 md:grid-cols-2">
				{rooms.map((room) => {
					const here = room.rows.filter((r) => !r.checkedOutAt);
					return (
						<section
							key={room.id ?? "other"}
							className="rounded-2xl border bg-card p-4"
						>
							<h2 className="flex items-baseline justify-between font-bold text-lg">
								{room.name}
								<span className="font-normal text-muted-foreground text-sm">
									{here.length} here · {room.rows.length} today
								</span>
							</h2>
							{room.rows.length === 0 ? (
								<p className="mt-2 text-muted-foreground text-sm">
									Nobody checked in yet.
								</p>
							) : (
								<ul className="mt-2 divide-y">
									{room.rows.map((r) => (
										<li
											key={r.id}
											className="flex items-center gap-2 py-2 text-sm"
										>
											<span
												className={`min-w-0 flex-1 font-semibold ${r.checkedOutAt ? "text-muted-foreground line-through" : ""}`}
											>
												{r.name}
											</span>
											<span className="font-mono">{r.code}</span>
											<span className="w-20 text-right text-muted-foreground text-xs">
												{r.checkedOutAt
													? `out ${formatInCampusTz(r.checkedOutAt, timezone, "time")}`
													: formatInCampusTz(r.checkedInAt, timezone, "time")}
											</span>
											{r.checkedOutAt ? null : (
												<form action={callParentFormAction}>
													<input type="hidden" name="eventId" value={eventId} />
													<input type="hidden" name="checkinId" value={r.id} />
													<ConfirmSubmit
														message={`Put "Parent of ${r.code}" on the screens in the service? Only the code and room are shown.`}
														className="inline-flex min-h-11 items-center rounded-full bg-[#F26B4F] px-3 font-semibold text-white text-xs"
													>
														Call parent
													</ConfirmSubmit>
												</form>
											)}
											<form action={undoCheckinFormAction}>
												<input type="hidden" name="eventId" value={eventId} />
												<input type="hidden" name="checkinId" value={r.id} />
												<ConfirmSubmit
													message={`Remove ${r.name}'s check-in? Use this only for mistakes.`}
													className="text-muted-foreground text-xs underline"
												>
													Undo
												</ConfirmSubmit>
											</form>
										</li>
									))}
								</ul>
							)}
						</section>
					);
				})}
			</div>
		</div>
	);
}
