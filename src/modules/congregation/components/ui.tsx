// Small building blocks for the congregation app's warm look (docs/07 § 35):
// section headings, date blocks, quick-action tiles and event cards. Rounded squares,
// not circles; white cards on Sand.

import type { LucideIcon } from "lucide-react";
import { ChevronRight, Ticket } from "lucide-react";
import Link from "next/link";
import { pillLink } from "@/components/big-tabs";
import { EventPicture } from "@/modules/calendar/components/event-picture";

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
					<Link href={href} className={`${pillLink}`}>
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
	/** Null: a registration with no date — a ticket instead (docs/07 § 79). */
	date: Date | null;
	timezone: string;
	color: string;
	size?: "md" | "lg";
}) {
	if (!date) {
		return (
			<span
				className={`flex shrink-0 items-center justify-center rounded-xl ${size === "lg" ? "size-16" : "size-13"}`}
				style={{ background: `${color}26`, color }}
			>
				<Ticket className="size-6" aria-hidden="true" />
			</span>
		);
	}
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
			style={{ background: `${color}26` }}
		>
			<span
				className="font-bold font-heading text-[10px] tracking-widest"
				style={{ color }}
			>
				{month}
			</span>
			<span
				className={`font-extrabold font-heading text-foreground ${size === "lg" ? "text-2xl" : "text-xl"}`}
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
		teal: "bg-hc-teal/15 text-hc-accent",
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

function monthDay(date: Date, timezone: string) {
	return {
		month: date
			.toLocaleString("en-US", { month: "short", timeZone: timezone })
			.toUpperCase(),
		day: date.toLocaleString("en-US", { day: "numeric", timeZone: timezone }),
	};
}

type EventCardProps = {
	href: string;
	/** Signed link to the event's picture, if a leader added one. */
	imageUrl: string | null | undefined;
	color: string;
	name: string;
	/** Null: a registration with no date (docs/07 § 79). */
	date: Date | null;
	timezone: string;
	meta?: string;
	badge?: React.ReactNode;
};

/**
 * Event card for the swipeable rows (docs/07 § 36). With a picture: the
 * picture on top and a small date chip over it. Without one: the plain
 * card — a thin band in the calendar color and a date block.
 */
export function EventCard({
	href,
	imageUrl,
	color,
	name,
	date,
	timezone,
	meta,
	badge,
}: EventCardProps) {
	const text = (
		<>
			<span className="line-clamp-2 font-bold font-heading text-sm leading-snug">
				{name}
			</span>
			{meta ? (
				<span className="truncate text-muted-foreground text-xs">{meta}</span>
			) : null}
			{badge ? <span className="mt-auto pt-1">{badge}</span> : null}
		</>
	);
	const cls =
		"hc-card flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg";
	const md = date ? monthDay(date, timezone) : null;
	if (!imageUrl) {
		// No picture: a colored panel the same shape as a picture, with the
		// date large, so every card in a row lines up (docs/07 § 100).
		return (
			<Link href={href} className={cls}>
				<span
					aria-hidden="true"
					className="relative flex aspect-video items-center justify-center overflow-hidden"
					style={{
						background: `linear-gradient(135deg, ${color}33, ${color}14)`,
					}}
				>
					{md ? (
						<span
							className="flex flex-col items-center leading-none"
							style={{ color }}
						>
							<span className="font-bold font-heading text-sm tracking-widest">
								{md.month}
							</span>
							<span className="font-extrabold font-heading text-5xl">
								{md.day}
							</span>
						</span>
					) : (
						<Ticket className="size-10" style={{ color }} />
					)}
				</span>
				<span className="flex flex-1 flex-col gap-1 p-3">{text}</span>
			</Link>
		);
	}
	return (
		<Link href={href} className={cls}>
			<span className="relative block">
				<EventPicture src={imageUrl} />
				{md ? (
					<span className="absolute top-2.5 left-2.5 flex flex-col items-center rounded-lg bg-white/95 px-2 py-1 leading-none text-hc-deep shadow-sm">
						<span
							className="font-bold font-heading text-[9px] tracking-widest"
							style={{ color }}
						>
							{md.month}
						</span>
						<span className="font-extrabold font-heading text-base">
							{md.day}
						</span>
					</span>
				) : null}
			</span>
			<span className="flex flex-1 flex-col gap-1 p-3">{text}</span>
		</Link>
	);
}

/**
 * List row: the event's picture on the left when it has one, otherwise the
 * date block; name and time on the right.
 */
export function EventRow({
	href,
	imageUrl,
	color,
	name,
	date,
	timezone,
	meta,
	badge,
}: EventCardProps) {
	return (
		<Link
			href={href}
			className="hc-card flex items-center gap-3 p-2.5 pr-3 transition hover:shadow-lg"
		>
			{imageUrl ? (
				<span className="w-28 shrink-0 overflow-hidden rounded-xl">
					<EventPicture src={imageUrl} />
				</span>
			) : (
				<DateBlock date={date} timezone={timezone} color={color} />
			)}
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="line-clamp-2 font-bold font-heading text-sm leading-snug">
					{name}
				</span>
				{meta ? (
					<span className="truncate text-muted-foreground text-xs">{meta}</span>
				) : null}
				{badge ? <span className="pt-1">{badge}</span> : null}
			</span>
			{badge ? null : (
				<ChevronRight
					className="size-4 shrink-0 text-muted-foreground"
					aria-hidden="true"
				/>
			)}
		</Link>
	);
}
