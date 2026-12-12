"use client";
// Headcount entry (docs/07 § 68): one big number per group with − / +
// buttons (easy with a thumb at the back of the room) and a running total.
// Used by ushers in the members app and by staff in the leader app.

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { saveHeadcountsFormAction } from "../actions";

type Cat = {
	id: string;
	name: string;
	color: number;
	total: number | null;
	/** Filled in by kids check-in — shown, not typed. */
	auto?: boolean;
};

function Save({ label }: { label: string }) {
	const { pending } = useFormStatus();
	return (
		<Button
			type="submit"
			size="lg"
			className="w-full rounded-2xl"
			disabled={pending}
		>
			{pending ? "Saving…" : label}
		</Button>
	);
}

export function CountForm({
	eventId,
	sessionKey,
	categories,
	note,
	app,
}: {
	eventId: string;
	sessionKey: string;
	categories: Cat[];
	note: string | null;
	app: "my" | "leader";
}) {
	const [values, setValues] = useState<Record<string, string>>(() =>
		Object.fromEntries(
			categories.map((c) => [c.id, c.total === null ? "" : String(c.total)]),
		),
	);
	const total = Object.values(values).reduce(
		(n, v) => n + (/^\d+$/.test(v) ? Number(v) : 0),
		0,
	);
	const bump = (id: string, by: number) =>
		setValues((v) => {
			const n = /^\d+$/.test(v[id] ?? "") ? Number(v[id]) : 0;
			return { ...v, [id]: String(Math.max(0, n + by)) };
		});

	return (
		<form action={saveHeadcountsFormAction} className="flex flex-col gap-3">
			<input type="hidden" name="eventId" value={eventId} />
			<input type="hidden" name="key" value={sessionKey} />
			<input type="hidden" name="app" value={app} />
			<ul className="flex flex-col gap-2">
				{categories.map((c) => (
					<li
						key={c.id}
						className="flex items-center gap-3 rounded-2xl border bg-card p-3"
					>
						<span
							className="h-10 w-1.5 shrink-0 rounded-full"
							style={{ background: `var(--viz-${c.color})` }}
							aria-hidden="true"
						/>
						<label
							htmlFor={`count-${c.id}`}
							className="min-w-0 flex-1 font-semibold"
						>
							{c.name}
						</label>
						{c.auto ? (
							<span className="text-right">
								<span className="block font-bold text-xl tabular-nums">
									{c.total ?? 0}
								</span>
								<span className="block text-muted-foreground text-xs">
									from kids check-in
								</span>
							</span>
						) : (
							<>
								<button
									type="button"
									onClick={() => bump(c.id, -1)}
									className="flex size-11 items-center justify-center rounded-full border bg-background active:scale-95"
									aria-label={`One less ${c.name}`}
								>
									<Minus className="size-5" aria-hidden="true" />
								</button>
								<input
									id={`count-${c.id}`}
									name={`count_${c.id}`}
									inputMode="numeric"
									pattern="[0-9]*"
									autoComplete="off"
									placeholder="—"
									value={values[c.id] ?? ""}
									onChange={(e) =>
										setValues((v) => ({
											...v,
											[c.id]: e.target.value.replace(/\D/g, "").slice(0, 5),
										}))
									}
									className="h-11 w-20 rounded-xl border bg-background text-center font-bold text-xl tabular-nums"
								/>
								<button
									type="button"
									onClick={() => bump(c.id, 1)}
									className="flex size-11 items-center justify-center rounded-full border bg-background active:scale-95"
									aria-label={`One more ${c.name}`}
								>
									<Plus className="size-5" aria-hidden="true" />
								</button>
							</>
						)}
					</li>
				))}
			</ul>
			<p className="flex items-baseline justify-between rounded-2xl bg-muted/50 px-4 py-3">
				<span className="font-semibold">Total</span>
				<span className="font-extrabold font-heading text-3xl tabular-nums">
					{total}
				</span>
			</p>
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-medium">Note (optional)</span>
				<textarea
					name="note"
					defaultValue={note ?? ""}
					maxLength={500}
					rows={2}
					placeholder="Rainy morning, baptism Sunday…"
					className="rounded-xl border bg-background px-3 py-2 text-sm"
				/>
			</label>
			<p className="text-muted-foreground text-xs">
				Leave a box empty if that group wasn't counted.
			</p>
			<Save label="Save counts" />
		</form>
	);
}
