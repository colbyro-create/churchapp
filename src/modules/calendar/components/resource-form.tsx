"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	type ResourceFormState,
	saveResourceFormAction,
} from "../rooms/actions";
import type { ResourceRow } from "../rooms/queries";

const selectClass =
	"h-11 rounded-xl border border-input bg-transparent px-3 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Add a room/item, or edit one (pass `initial`). */
export function ResourceForm({ initial }: { initial?: ResourceRow }) {
	const [state, action, pending] = useActionState<ResourceFormState, FormData>(
		saveResourceFormAction,
		{ attempt: 0 },
	);
	const p = initial?.id ?? "new";
	return (
		<form action={action} className="flex flex-col gap-3">
			{initial ? <input type="hidden" name="id" value={initial.id} /> : null}
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			<div className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_auto_7rem]">
				<label htmlFor={`${p}-name`} className="sr-only">
					Name
				</label>
				<Input
					id={`${p}-name`}
					name="name"
					required
					maxLength={80}
					defaultValue={initial?.name}
					placeholder="Name, e.g. Fellowship Hall"
				/>
				<label htmlFor={`${p}-kind`} className="sr-only">
					Type
				</label>
				<select
					id={`${p}-kind`}
					name="kind"
					defaultValue={initial?.kind ?? "room"}
					className={selectClass}
				>
					<option value="room">Room</option>
					<option value="equipment">Equipment</option>
				</select>
				<label htmlFor={`${p}-cap`} className="sr-only">
					Holds how many people (optional)
				</label>
				<Input
					id={`${p}-cap`}
					name="capacity"
					type="number"
					min={1}
					inputMode="numeric"
					defaultValue={initial?.capacity ?? ""}
					placeholder="Seats"
					className="max-sm:col-span-2"
				/>
			</div>
			<label htmlFor={`${p}-notes`} className="sr-only">
				Notes (optional)
			</label>
			<Input
				id={`${p}-notes`}
				name="notes"
				maxLength={500}
				defaultValue={initial?.notes ?? ""}
				placeholder="Notes (optional) — e.g. has a projector"
			/>
			<Button type="submit" size="sm" className="w-fit" disabled={pending}>
				{pending ? "Saving…" : initial ? "Save" : "Add"}
			</Button>
		</form>
	);
}
