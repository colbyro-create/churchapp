"use client";
// "Dates I can't serve" (docs/07 § 150): pick a month from the drop-down,
// then tap that month's Sundays. Taps in other months stay picked (their
// boxes are only hidden), so one Save sends them all.
import { useState } from "react";

export type PickMonth = {
	key: string;
	name: string;
	days: {
		day: string;
		top: string;
		num: number;
		label: string;
		blocked: boolean;
	}[];
};

export function SundayPicker({ months }: { months: PickMonth[] }) {
	const [month, setMonth] = useState(months[0]?.key ?? "");
	const [picked, setPicked] = useState<Set<string>>(new Set());
	const countIn = (m: PickMonth) =>
		m.days.filter((d) => picked.has(d.day)).length;
	return (
		<div className="flex flex-col gap-3">
			<label
				htmlFor="bo-month"
				className="flex flex-col gap-1 font-semibold text-sm"
			>
				Month
				<select
					id="bo-month"
					value={month}
					onChange={(e) => setMonth(e.target.value)}
					className="h-12 rounded-2xl border border-input bg-transparent px-4 font-normal text-base"
				>
					{months.map((m) => {
						const n = countIn(m);
						return (
							<option key={m.key} value={m.key}>
								{m.name}
								{n ? ` (${n} picked)` : ""}
							</option>
						);
					})}
				</select>
			</label>
			{months.map((m) => (
				<fieldset
					key={m.key}
					hidden={m.key !== month}
					className="flex flex-col gap-2"
				>
					<legend className="sr-only">Sundays in {m.name}</legend>
					<div className="flex flex-wrap gap-2">
						{m.days.map((d) => (
							<label
								key={d.day}
								className={`flex size-16 flex-col items-center justify-center rounded-2xl border-2 text-center ${
									d.blocked
										? "cursor-default border-transparent bg-black/5 text-muted-foreground line-through dark:bg-white/10"
										: "cursor-pointer border-border has-[:checked]:border-hc-coral has-[:checked]:bg-hc-coral has-[:checked]:text-white"
								}`}
							>
								<input
									type="checkbox"
									name="day"
									value={d.day}
									disabled={d.blocked}
									checked={picked.has(d.day)}
									onChange={(e) => {
										const next = new Set(picked);
										if (e.target.checked) next.add(d.day);
										else next.delete(d.day);
										setPicked(next);
									}}
									className="sr-only"
									aria-label={`${d.label}${d.blocked ? " (already marked)" : ""}`}
								/>
								<span className="text-xs">{d.top}</span>
								<span className="font-bold text-lg leading-none">{d.num}</span>
							</label>
						))}
					</div>
				</fieldset>
			))}
			<p className="text-muted-foreground text-sm">
				{picked.size
					? `${picked.size} ${picked.size === 1 ? "day" : "days"} picked.`
					: "Tap the Sundays you'll be away. Crossed-out days are already marked."}
			</p>
		</div>
	);
}
