"use client";
// Tick children and confirm rooms (docs/07 § 69). The room is suggested
// from each child's age/grade; the volunteer can change it.

import { Check } from "lucide-react";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import type { FamilyChild } from "../checkin";
import { checkInFormAction } from "../checkin-actions";

type Room = { id: string; name: string; ruleText: string };

function Submit({ count }: { count: number }) {
	const { pending } = useFormStatus();
	return (
		<button
			type="submit"
			disabled={pending || count === 0}
			className="h-16 rounded-2xl bg-primary font-bold text-lg text-primary-foreground disabled:opacity-50"
		>
			{pending
				? "Checking in…"
				: count === 0
					? "Tick a child"
					: `Check in ${count} ${count === 1 ? "child" : "children"}`}
		</button>
	);
}

export function CheckinForm({
	eventId,
	householdId,
	sessionKey,
	rooms,
	kids,
	stickers = false,
}: {
	eventId: string;
	householdId: string;
	sessionKey: string;
	rooms: Room[];
	kids: FamilyChild[];
	/** Sticker check-in (docs/07 § 138): type each child's sticker number. */
	stickers?: boolean;
}) {
	const [picked, setPicked] = useState<Record<string, boolean>>(() =>
		Object.fromEntries(
			kids.map((k) => [
				k.personId,
				Boolean(k.suggestedRoomId) &&
					(!k.checkedIn || k.checkedIn.out || k.checkedIn.pending),
			]),
		),
	);
	const [room, setRoom] = useState<Record<string, string>>(() =>
		Object.fromEntries(kids.map((k) => [k.personId, k.suggestedRoomId ?? ""])),
	);
	const count = kids.filter(
		(k) => picked[k.personId] && room[k.personId],
	).length;
	return (
		<form action={checkInFormAction} className="flex flex-col gap-3">
			<input type="hidden" name="eventId" value={eventId} />
			<input type="hidden" name="householdId" value={householdId} />
			<input type="hidden" name="key" value={sessionKey} />
			<ul className="flex flex-col gap-2">
				{kids.map((k) => {
					const on = Boolean(picked[k.personId]);
					const pre = k.checkedIn?.pending === true;
					const here = k.checkedIn && !k.checkedIn.out && !pre;
					return (
						<li
							key={k.personId}
							className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${
								on ? "border-primary bg-primary/5" : "bg-card"
							}`}
						>
							<label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
								<input
									type="checkbox"
									name={`pick_${k.personId}`}
									checked={on}
									onChange={(e) =>
										setPicked((p) => ({ ...p, [k.personId]: e.target.checked }))
									}
									className="peer sr-only"
								/>
								<span
									className={`flex size-9 shrink-0 items-center justify-center rounded-full border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-ring ${
										on
											? "border-primary bg-primary text-primary-foreground"
											: "border-muted-foreground/40"
									}`}
									aria-hidden="true"
								>
									{on ? <Check className="size-5" /> : null}
								</span>
								<span className="min-w-0">
									<span className="block font-bold text-lg">{k.firstName}</span>
									<span className="block text-muted-foreground text-sm">
										{k.ageText ?? "No birthday on record"}
										{pre
											? " · Pre-checked by a parent — confirm to check in"
											: here
												? ` · Checked in${k.checkedIn?.roomName ? ` to ${k.checkedIn.roomName}` : ""} (${k.checkedIn?.code})`
												: k.checkedIn?.out
													? " · Picked up earlier"
													: ""}
									</span>
									{k.medical ? (
										<span className="mt-1 block w-fit rounded-lg bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 text-sm dark:bg-amber-400/20 dark:text-amber-200">
											⚠ {k.medical}
										</span>
									) : null}
								</span>
							</label>
							{stickers && on ? (
								<label className="flex items-center gap-2 text-sm">
									<span className="font-semibold">Sticker #</span>
									<input
										name={`sticker_${k.personId}`}
										inputMode="numeric"
										pattern="[0-9]{4}"
										maxLength={4}
										autoComplete="off"
										placeholder="4827"
										aria-label={`Sticker number for ${k.firstName}`}
										className="h-12 w-24 rounded-xl border bg-background px-3 text-center font-bold text-lg tracking-widest"
									/>
								</label>
							) : null}
							<label className="flex items-center gap-2 text-sm">
								<span className="sr-only">Room for {k.firstName}</span>
								<select
									name={`room_${k.personId}`}
									value={room[k.personId] ?? ""}
									onChange={(e) =>
										setRoom((r) => ({ ...r, [k.personId]: e.target.value }))
									}
									className="h-12 rounded-xl border bg-background px-3 font-semibold"
								>
									<option value="">Pick a room</option>
									{rooms.map((r) => (
										<option key={r.id} value={r.id}>
											{r.name}
										</option>
									))}
								</select>
							</label>
						</li>
					);
				})}
			</ul>
			<p className="text-muted-foreground text-xs">
				{stickers
					? "Put a sticker on each child and type its number. That number is their pick-up code. Leave it blank to print tags instead."
					: "Rooms are picked from each child's age. Change one if needed. Children checked in together share one pick-up code."}
			</p>
			<Submit count={count} />
		</form>
	);
}
