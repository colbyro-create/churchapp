// Small building blocks for the congregation app's warm look (docs/07 § 35):
// section headings, date blocks and quick-action tiles. Rounded squares,
// not circles; white cards on Sand.

import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import Link from "next/link";

export function Section({
	title,
	href,
	linkLabel = "See all",
	children,
}: {
	title: string;
	href?: string;
	linkLabel?: string;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-3">
			<div className="flex items-end justify-between gap-3">
				<h2 className="font-extrabold font-heading text-lg tracking-tight">
					{title}
				</h2>
				{href ? (
					<Link
						href={href}
						className="flex items-center font-semibold text-hc-teal-dark text-sm hover:underline"
					>
						{linkLabel}
						<ChevronRight className="size-4" aria-hidden="true" />
					</Link>
				) : null}
			</div>
			{children}
		</section>
	);
}

/** "DEC / 13" block in the event's color, in the church's time zone. */
export function DateBlock({
	date,
	timezone,
	color,
	size = "md",
}: {
	date: Date;
	timezone: string;
	color: string;
	size?: "md" | "lg";
}) {
	const month = date
		.toLocaleString("en-US", { month: "short", timeZone: timezone })
		.toUpperCase();
	const day = date.toLocaleString("en-US", {
		day: "numeric",
		timeZone: timezone,
	});
	return (
		<span
			className={`flex shrink-0 flex-col items-center justify-center rounded-xl leading-none ${size === "lg" ? "size-16" : "size-13"}`}
			style={{ background: `${color}26`, color: "#0b2e36" }}
		>
			<span
				className="font-bold font-heading text-[10px] tracking-widest"
				style={{ color }}
			>
				{month}
			</span>
			<span
				className={`font-extrabold font-heading ${size === "lg" ? "text-2xl" : "text-xl"}`}
			>
				{day}
			</span>
		</span>
	);
}

export function Tile({
	href,
	icon: Icon,
	title,
	subtitle,
	chip,
	external,
}: {
	href: string;
	icon: LucideIcon;
	title: string;
	subtitle: string;
	/** Icon square colors. */
	chip: string;
	external?: boolean;
}) {
	const body = (
		<>
			<span
				className={`flex size-11 items-center justify-center rounded-xl ${chip}`}
			>
				<Icon className="size-5.5" aria-hidden="true" />
			</span>
			<span className="mt-3 block font-extrabold font-heading">{title}</span>
			<span className="block text-muted-foreground text-xs">{subtitle}</span>
		</>
	);
	const cls =
		"hc-card block p-4 transition hover:-translate-y-0.5 hover:shadow-lg";
	return external ? (
		<a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
			{body}
		</a>
	) : (
		<Link href={href} className={cls}>
			{body}
		</Link>
	);
}

export function Badge({
	tone,
	children,
}: {
	tone: "teal" | "coral" | "sun" | "muted";
	children: React.ReactNode;
}) {
	const cls = {
		teal: "bg-hc-teal/15 text-hc-teal-dark",
		coral: "bg-hc-coral/15 text-[#b5452d]",
		sun: "bg-hc-sun/25 text-[#8a5d00]",
		muted: "bg-muted text-muted-foreground",
	}[tone];
	return (
		<span
			className={`shrink-0 rounded-md px-2 py-0.5 font-semibold text-xs ${cls}`}
		>
			{children}
		</span>
	);
}
