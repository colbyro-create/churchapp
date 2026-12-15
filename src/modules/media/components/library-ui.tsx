// Pieces of the Sermons library (docs/07 § 99): series covers and message
// rows. Pictures are the church's own YouTube thumbnails.

import { Play } from "lucide-react";
import Link from "next/link";
import { displayTitle } from "../library";
import { thumbUrl } from "../thumbnail";
import type { Video } from "../youtube";

export function Picture({
	id,
	src,
	className = "",
}: {
	id: string;
	/** A sharper picture when we know one exists. */
	src?: string;
	className?: string;
}) {
	return (
		<span
			className={`relative block aspect-video overflow-hidden bg-hc-deep ${className}`}
		>
			{/* biome-ignore lint/performance/noImgElement: YouTube's thumbnail CDN */}
			<img
				src={src ?? thumbUrl(id, "hqdefault")}
				alt=""
				loading="lazy"
				className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105"
			/>
		</span>
	);
}

export function SeriesCover(p: {
	href: string;
	name: string;
	meta: string;
	coverId: string;
	src?: string;
	current?: boolean;
	big?: boolean;
}) {
	return (
		<Link href={p.href} className="group flex flex-col gap-2">
			<span className="relative">
				<Picture
					id={p.coverId}
					src={p.src}
					className={`rounded-2xl shadow-md ${p.big ? "sm:rounded-3xl" : ""}`}
				/>
				{p.current ? (
					<span className="absolute top-2.5 left-2.5 rounded-full bg-hc-coral px-2.5 py-0.5 font-extrabold font-heading text-[11px] text-hc-deep uppercase tracking-wide">
						Current series
					</span>
				) : null}
			</span>
			<span className="px-0.5">
				<span
					className={`block font-extrabold font-heading leading-tight ${p.big ? "text-xl" : "text-base"}`}
				>
					{p.name}
				</span>
				<span className="text-muted-foreground text-sm">{p.meta}</span>
			</span>
		</Link>
	);
}

/** One message as a row: picture, (part number), title, date. */
export function MessageRow(p: {
	video: Video;
	date: string;
	part?: number | null;
	current?: boolean;
}) {
	return (
		<Link
			href={`/my/media/${p.video.id}`}
			aria-current={p.current ? "page" : undefined}
			className={`group flex items-center gap-3 rounded-2xl p-2 transition hover:bg-muted ${p.current ? "bg-muted" : ""}`}
		>
			<span className="relative w-32 shrink-0 sm:w-40">
				<Picture id={p.video.id} className="rounded-xl" />
				{p.current ? (
					<span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45 font-bold text-white text-xs">
						Playing
					</span>
				) : null}
			</span>
			<span className="min-w-0 flex-1">
				{p.part != null ? (
					<span className="font-extrabold font-heading text-hc-accent text-xs">
						Part {p.part}
					</span>
				) : null}
				<span className="line-clamp-2 block font-bold font-heading leading-snug">
					{displayTitle(p.video.title)}
				</span>
				<span className="text-muted-foreground text-sm">{p.date}</span>
			</span>
			<Play
				className="size-5 shrink-0 fill-current text-muted-foreground max-sm:hidden"
				aria-hidden="true"
			/>
		</Link>
	);
}
