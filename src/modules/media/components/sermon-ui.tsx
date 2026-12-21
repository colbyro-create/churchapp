// Pieces of the members Sermons page (docs/07 § 116, Option A): a sermon
// picture with its Continue watching bar, message rows, series tiles and
// the side-scrolling rows they sit in.

import { Check, Play } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { SeriesCard, SermonCard } from "../queries";
import { thumbUrl } from "../thumbnail";

/** "Dec 14" in the church's time zone. */
export function shortDate(d: Date, tz: string): string {
	return d.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: tz,
	});
}

/** "Dec 14 · Pastor Ryan" (date, then who preached when we know). */
export function sermonMeta(s: SermonCard, tz: string): string {
	return [shortDate(s.publishedAt, tz), s.speaker].filter(Boolean).join(" · ");
}

/** "The Table · Part 5", or null for a single message. */
export function seriesLine(s: SermonCard): string | null {
	if (!s.seriesTitle) return null;
	return s.part != null ? `${s.seriesTitle} · Part ${s.part}` : s.seriesTitle;
}

export function SermonPicture({
	sermon,
	src,
	className = "",
}: {
	sermon: SermonCard;
	src?: string | null;
	className?: string;
}) {
	return (
		<span
			className={`relative block aspect-video overflow-hidden bg-hc-deep ${className}`}
		>
			{/* biome-ignore lint/performance/noImgElement: YouTube's thumbnail CDN */}
			<img
				src={src ?? thumbUrl(sermon.id, "hqdefault")}
				alt=""
				loading="lazy"
				className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105"
			/>
			{sermon.watched ? (
				<span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-hc-teal text-white shadow">
					<Check className="size-3.5" strokeWidth={3} aria-label="Watched" />
				</span>
			) : null}
			{sermon.progress != null ? (
				<span className="absolute inset-x-0 bottom-0 h-1.5 bg-black/40">
					<span
						className="block h-full bg-hc-coral"
						style={{ width: `${sermon.progress}%` }}
					/>
				</span>
			) : null}
		</span>
	);
}

/** A labelled row that scrolls sideways (snaps one card at a time). */
export function Shelf({
	title,
	href,
	children,
}: {
	title: string;
	href?: string;
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-2.5">
			<div className="flex items-baseline justify-between gap-3">
				<h2 className="font-extrabold font-heading text-xl">{title}</h2>
				{href ? (
					<Link
						href={href}
						className="inline-flex h-11 items-center font-bold font-heading text-hc-accent text-sm hover:underline"
					>
						See all
					</Link>
				) : null}
			</div>
			<ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
				{children}
			</ul>
		</section>
	);
}

/** Continue watching / Up next card in a shelf. */
export function SermonTile({ sermon, tz }: { sermon: SermonCard; tz: string }) {
	const line = seriesLine(sermon);
	return (
		<li className="w-60 shrink-0 snap-start sm:w-64">
			<Link
				href={`/my/media/${sermon.id}`}
				className="group flex flex-col gap-2"
			>
				<SermonPicture sermon={sermon} className="rounded-2xl shadow-md" />
				<span className="px-0.5">
					{line ? (
						<span className="block font-bold font-heading text-hc-accent text-xs">
							{line}
						</span>
					) : null}
					<span className="line-clamp-2 block font-bold font-heading leading-snug">
						{sermon.title}
					</span>
					<span className="text-muted-foreground text-sm">
						{sermonMeta(sermon, tz)}
					</span>
				</span>
			</Link>
		</li>
	);
}

export function SeriesTile({
	series,
	tz,
	inGrid = false,
}: {
	series: SeriesCard;
	tz: string;
	inGrid?: boolean;
}) {
	return (
		<li className={inGrid ? "" : "w-60 shrink-0 snap-start sm:w-64"}>
			<Link
				href={`/my/media/series/${series.id}`}
				className="group flex flex-col gap-2"
			>
				<span className="relative block aspect-video overflow-hidden rounded-2xl bg-hc-deep shadow-md">
					{/* biome-ignore lint/performance/noImgElement: signed storage link or YouTube CDN */}
					<img
						src={series.picture}
						alt=""
						loading="lazy"
						className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105"
					/>
				</span>
				<span className="px-0.5">
					<span className="block font-extrabold font-heading leading-tight">
						{series.title}
					</span>
					<span className="text-muted-foreground text-sm">
						{series.count} {series.count === 1 ? "message" : "messages"} ·{" "}
						{shortDate(series.first, tz)}
						{series.count > 1 ? ` – ${shortDate(series.last, tz)}` : ""}
					</span>
				</span>
			</Link>
		</li>
	);
}

/** One message as a row: picture, (series · part), title, date · speaker. */
export function SermonRow({
	sermon,
	tz,
	showSeries = true,
	current = false,
}: {
	sermon: SermonCard;
	tz: string;
	showSeries?: boolean;
	current?: boolean;
}) {
	const line = showSeries
		? seriesLine(sermon)
		: sermon.part != null
			? `Part ${sermon.part}`
			: null;
	return (
		<Link
			href={`/my/media/${sermon.id}`}
			aria-current={current ? "page" : undefined}
			className={`group flex items-center gap-3 rounded-2xl p-2 transition hover:bg-muted ${current ? "bg-muted" : ""}`}
		>
			<span className="relative w-32 shrink-0 sm:w-40">
				<SermonPicture sermon={sermon} className="rounded-xl" />
				{current ? (
					<span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45 font-bold text-white text-xs">
						Playing
					</span>
				) : null}
			</span>
			<span className="min-w-0 flex-1">
				{line ? (
					<span className="block font-extrabold font-heading text-hc-accent text-xs">
						{line}
					</span>
				) : null}
				<span className="line-clamp-2 block font-bold font-heading leading-snug">
					{sermon.title}
				</span>
				<span className="text-muted-foreground text-sm">
					{sermonMeta(sermon, tz)}
				</span>
			</span>
			<Play
				className="size-5 shrink-0 fill-current text-muted-foreground max-sm:hidden"
				aria-hidden="true"
			/>
		</Link>
	);
}

export function TopicChips({
	topics,
}: {
	topics: Array<{ name: string; count?: number }>;
}) {
	return (
		<ul className="flex flex-wrap gap-2">
			{topics.map((t) => (
				<li key={t.name}>
					<Link
						href={`/my/media/topics/${encodeURIComponent(t.name)}`}
						className="inline-flex h-11 items-center rounded-full bg-hc-sand px-4 font-bold font-heading text-hc-deep text-sm transition hover:brightness-95 dark:bg-white/10 dark:text-white"
					>
						{t.name}
					</Link>
				</li>
			))}
		</ul>
	);
}
