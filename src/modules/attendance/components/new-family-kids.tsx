"use client";
// Children rows for the station's new-family form (docs/07 § 69).

import { Plus } from "lucide-react";
import { useState } from "react";

const input = "h-12 w-full rounded-xl border bg-background px-3 text-base";
const MAX = 8;
const ROW_KEYS = Array.from({ length: MAX }, (_, i) => `kid-${i}`);

export function NewFamilyKids() {
	const [rows, setRows] = useState(1);
	return (
		<fieldset className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
			<legend className="px-1 font-semibold">Children</legend>
			{ROW_KEYS.slice(0, rows).map((rowKey, i) => (
				<div
					key={rowKey}
					className="grid gap-3 border-b pb-3 last:border-0 sm:grid-cols-3"
				>
					<label className="flex flex-col gap-1 text-sm">
						First name
						<input
							name={`kid_first_${i}`}
							required={i === 0}
							maxLength={60}
							autoComplete="off"
							className={input}
						/>
					</label>
					<label className="flex flex-col gap-1 text-sm">
						Last name (if different)
						<input
							name={`kid_last_${i}`}
							maxLength={60}
							autoComplete="off"
							className={input}
						/>
					</label>
					<label className="flex flex-col gap-1 text-sm">
						Birthday
						<input
							name={`kid_birth_${i}`}
							type="date"
							required={i === 0}
							className={input}
						/>
					</label>
				</div>
			))}
			{rows < MAX ? (
				<button
					type="button"
					onClick={() => setRows((n) => Math.min(MAX, n + 1))}
					className="flex items-center gap-2 self-start rounded-xl border px-4 py-2 font-semibold text-sm"
				>
					<Plus className="size-4" aria-hidden="true" />
					Add another child
				</button>
			) : null}
		</fieldset>
	);
}
