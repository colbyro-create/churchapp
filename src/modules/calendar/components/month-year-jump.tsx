"use client";

// The calendar title as two drop-downs: pick a month or a year and the
// calendar jumps straight there (docs/07 § 98). Each <select> sits invisibly
// over its word, so the title reads as plain text that fits exactly.

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import type { Ymd } from "../grid";
import { type CalendarView, jumpHref, MONTH_NAMES, yearOptions } from "../nav";

export function MonthYearJump(p: {
	year: number;
	month: number;
	anchor: Ymd;
	view: CalendarView;
	cal?: string;
	thisYear: number;
}) {
	const router = useRouter();
	const go = (year: number, month: number) =>
		router.push(jumpHref(p.view, p.anchor, year, month, p.cal));
	return (
		<h1 className="flex min-w-0 items-center gap-x-2 font-bold font-heading text-2xl tracking-tight sm:text-3xl">
			<Pick
				label="Jump to month"
				text={MONTH_NAMES[p.month - 1]}
				value={p.month}
				options={MONTH_NAMES.map((n, i) => ({ value: i + 1, label: n }))}
				onPick={(m) => go(p.year, m)}
			/>
			<Pick
				label="Jump to year"
				text={String(p.year)}
				value={p.year}
				options={yearOptions(p.thisYear, p.year).map((y) => ({
					value: y,
					label: String(y),
				}))}
				onPick={(y) => go(y, p.month)}
				accent
			/>
		</h1>
	);
}

function Pick(p: {
	label: string;
	text: string;
	value: number;
	options: { value: number; label: string }[];
	onPick: (v: number) => void;
	accent?: boolean;
}) {
	return (
		<span className="relative inline-flex shrink-0 items-center gap-0.5 rounded-xl px-1 transition hover:bg-muted focus-within:ring-2 focus-within:ring-hc-teal">
			<span className={p.accent ? "text-hc-accent" : undefined}>{p.text}</span>
			<ChevronDown
				className="size-5 text-muted-foreground"
				aria-hidden="true"
			/>
			<select
				aria-label={p.label}
				value={p.value}
				onChange={(e) => p.onPick(Number(e.target.value))}
				className="absolute inset-0 cursor-pointer appearance-none opacity-0"
			>
				{p.options.map((o) => (
					<option key={o.value} value={o.value}>
						{o.label}
					</option>
				))}
			</select>
		</span>
	);
}
