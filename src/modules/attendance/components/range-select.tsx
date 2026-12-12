"use client";
// Date range drop-down for Attendance (docs/07 § 72): pick Last 7 days …
// All time, or Custom dates. Changing it goes straight to that range.

import { CalendarRange } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function RangeSelect({
	value,
	options,
}: {
	value: string;
	options: { value: string; label: string; href: string }[];
}) {
	const router = useRouter();
	const [pending, start] = useTransition();
	return (
		<label className="relative inline-flex items-center">
			<span className="sr-only">Dates</span>
			<CalendarRange
				className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
				aria-hidden="true"
			/>
			<select
				value={value}
				disabled={pending}
				onChange={(e) => {
					const o = options.find((x) => x.value === e.target.value);
					if (o) start(() => router.push(o.href));
				}}
				className="h-10 appearance-none rounded-xl border bg-card py-0 pr-9 pl-9 font-semibold text-sm"
			>
				{options.map((o) => (
					<option key={o.value} value={o.value}>
						{o.label}
					</option>
				))}
			</select>
			<span
				className="pointer-events-none absolute right-3 text-muted-foreground text-xs"
				aria-hidden="true"
			>
				▾
			</span>
		</label>
	);
}
