// Small single-series bar charts for the Stats page. One hue (brand teal,
// validated against both card surfaces), counts as direct labels in text
// ink, recessive tracks, 4px rounded data-ends. Server components.
import Link from "next/link";
import type { Bar } from "@/modules/stats/compute";

const pct = (n: number, max: number) => (max === 0 ? 0 : (n / max) * 100);

/** Horizontal bars: label · bar · count. Each row can link somewhere. */
export function HBars({
	bars,
	total,
	hrefFor,
}: {
	bars: Bar[];
	/** For the "x%" in each row's hover text. */
	total: number;
	hrefFor?: (b: Bar) => string | null;
}) {
	const max = Math.max(...bars.map((b) => b.count), 0);
	return (
		<ul className="flex flex-col gap-2">
			{bars.map((b) => {
				const share = total ? Math.round((b.count / total) * 100) : 0;
				const href = hrefFor?.(b) ?? null;
				const row = (
					<>
						<span className="w-24 shrink-0 truncate text-muted-foreground text-sm">
							{b.label}
						</span>
						<span className="relative h-3 flex-1 rounded-r bg-muted/60">
							<span
								className="absolute inset-y-0 left-0 rounded-r bg-hc-teal"
								style={{ width: `${pct(b.count, max)}%` }}
							/>
						</span>
						<span className="w-10 shrink-0 text-right font-medium text-sm tabular-nums">
							{b.count}
						</span>
					</>
				);
				const title = `${b.label}: ${b.count} (${share}%)`;
				return (
					<li key={b.key}>
						{href ? (
							<Link
								href={href}
								title={title}
								className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-0.5 hover:bg-muted/50"
							>
								{row}
							</Link>
						) : (
							<div title={title} className="flex items-center gap-3 py-0.5">
								{row}
							</div>
						)}
					</li>
				);
			})}
		</ul>
	);
}

/** Vertical columns (e.g. new people per month), count above each. */
export function Columns({ bars }: { bars: Bar[] }) {
	const max = Math.max(...bars.map((b) => b.count), 0);
	return (
		<div
			className="grid h-40 items-end gap-2"
			style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
		>
			{bars.map((b) => (
				<div
					key={b.key}
					title={`${b.label}: ${b.count}`}
					className="flex h-full flex-col items-center justify-end gap-1"
				>
					<span className="font-medium text-xs tabular-nums">{b.count}</span>
					<span
						className="w-full max-w-10 rounded-t bg-hc-teal"
						style={{
							height: `${Math.max(pct(b.count, max), b.count ? 4 : 0)}%`,
						}}
					/>
					<span className="border-border border-t pt-1 text-muted-foreground text-xs">
						{b.label}
					</span>
				</div>
			))}
		</div>
	);
}
