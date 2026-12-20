"use client";

// Series drop-down for a sermon (docs/07 § 116); "New series…" shows a box
// for its name.

import { useState } from "react";

export function SeriesPicker({
	choices,
	value,
	className,
}: {
	choices: Array<{ id: string; title: string }>;
	value: string;
	className: string;
}) {
	const [v, setV] = useState(value);
	return (
		<div className="flex flex-col gap-2">
			<select
				id="seriesId"
				name="seriesId"
				value={v}
				onChange={(e) => setV(e.target.value)}
				className={className}
			>
				<option value="">No series (a single message)</option>
				{choices.map((c) => (
					<option key={c.id} value={c.id}>
						{c.title}
					</option>
				))}
				<option value="new">New series…</option>
			</select>
			{v === "new" ? (
				<input
					name="newSeries"
					required
					maxLength={120}
					placeholder="Name of the new series"
					aria-label="Name of the new series"
					className={className}
				/>
			) : null}
		</div>
	);
}
