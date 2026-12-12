// Station: pick-up by code (docs/07 § 69).
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { pickupList } from "@/modules/attendance/checkin";
import { checkOutFormAction } from "@/modules/attendance/checkin-actions";
import { getChurchPlace } from "@/modules/calendar/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export default async function StationPickupPage({
	params,
	searchParams,
}: {
	params: Promise<{ eventId: string }>;
	searchParams: Promise<{ code?: string; msg?: string; done?: string }>;
}) {
	const [{ eventId }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const found = sp.code ? await pickupList(user, eventId, sp.code) : null;
	const { timezone } = await getChurchPlace();
	const waiting = found?.rows.filter((r) => !r.out) ?? [];
	return (
		<div className="flex flex-col gap-5">
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			<form method="get" className="flex gap-2">
				<label htmlFor="code" className="sr-only">
					Pick-up code
				</label>
				<input
					id="code"
					name="code"
					defaultValue={found?.code ?? ""}
					autoComplete="off"
					autoCapitalize="characters"
					maxLength={6}
					placeholder="Code on the parent tag"
					className="h-14 min-w-0 flex-1 rounded-2xl border bg-card px-4 font-bold text-2xl uppercase tracking-[0.2em] placeholder:font-normal placeholder:text-lg placeholder:tracking-normal"
				/>
				<button
					type="submit"
					className="h-14 rounded-2xl bg-primary px-5 font-semibold text-primary-foreground"
				>
					Look up
				</button>
			</form>
			{sp.code && !found ? (
				<p className="rounded-2xl border bg-card p-5 text-muted-foreground">
					Codes are 4 letters and numbers, like K7M4.
				</p>
			) : null}
			{found && found.rows.length === 0 ? (
				<p className="rounded-2xl border border-rose-300 bg-rose-50 p-5 font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-100">
					No child is checked in with code {found.code} today. Don't release any
					child — get a kids leader.
				</p>
			) : null}
			{found && found.rows.length > 0 ? (
				<form action={checkOutFormAction} className="flex flex-col gap-3">
					<input type="hidden" name="eventId" value={eventId} />
					<input type="hidden" name="code" value={found.code} />
					<ul className="flex flex-col gap-2">
						{found.rows.map((r) => (
							<li key={r.id}>
								<label className="flex items-center gap-3 rounded-2xl border bg-card p-4">
									<input
										type="checkbox"
										name="id"
										value={r.id}
										defaultChecked={!r.out}
										disabled={r.out}
										className="size-7 accent-[var(--primary)]"
									/>
									<span className="min-w-0 flex-1">
										<span className="block font-bold text-lg">{r.name}</span>
										<span className="block text-muted-foreground text-sm">
											{r.room ?? "No room"} · in at{" "}
											{formatInCampusTz(r.checkedInAt, timezone, "time")}
											{r.out ? " · already picked up" : ""}
										</span>
									</span>
								</label>
							</li>
						))}
					</ul>
					{waiting.length ? (
						<button
							type="submit"
							className="h-16 rounded-2xl bg-primary font-bold text-lg text-primary-foreground"
						>
							Picked up
						</button>
					) : (
						<p className="text-center text-muted-foreground">
							Everyone with this code has been picked up.
						</p>
					)}
				</form>
			) : null}
		</div>
	);
}
