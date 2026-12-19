// The members Home Sunday card (docs/07 § 90): when the next service is,
// the series, a countdown and Watch live · Serve · Check kids in, over the
// church's photo or short silent video (set in the leader app, Settings →
// Home picture). The video always plays muted and loops; it's left out for
// "reduce motion" (CSS) and data saver (the page skips it). With neither,
// the teal card.

import Link from "next/link";
import { YOUTUBE } from "@/modules/media/links";
import type { NextService } from "../home-queries";
import { Countdown } from "./countdown";

const WHITE =
	"inline-flex h-12 items-center justify-center rounded-full bg-white px-5 font-bold font-heading text-base text-hc-deep shadow-lg transition hover:bg-hc-sand active:scale-[0.98]";
export const GLASS =
	"inline-flex h-12 items-center justify-center rounded-full bg-white/15 px-5 font-bold font-heading text-base text-white ring-1 ring-white/40 backdrop-blur-sm transition hover:bg-white/25";

export function SundayCard({
	service,
	dayLabel,
	time,
	imageUrl,
	videoUrl,
	videoType,
	focus = { x: 50, y: 50 },
	invite,
}: {
	service: NextService;
	dayLabel: string;
	time: string;
	imageUrl: string | null;
	videoUrl: string | null;
	videoType: string | null;
	/** Spot kept in view when the picture is cropped (docs/07 § 106). */
	focus?: { x: number; y: number };
	/** "Invite a friend" to this Sunday (docs/07 § 111). */
	invite?: React.ReactNode;
}) {
	const position = { objectPosition: `${focus.x}% ${focus.y}%` };
	const hasMedia = !!(imageUrl || videoUrl);
	const series = service.seriesTitle
		? `Series: ${service.seriesTitle}${service.seriesWeek ? ` · Week ${service.seriesWeek}` : ""}`
		: service.topic || null;
	return (
		<section
			aria-label="This Sunday"
			className="-mx-4 -mt-2 relative isolate flex min-h-[23rem] flex-col justify-end overflow-hidden px-5 pt-10 pb-6 text-white sm:mx-0 sm:mt-0 sm:min-h-[22rem] sm:rounded-[2rem] sm:px-8 sm:pb-8"
		>
			<div
				aria-hidden="true"
				className="-z-30 absolute inset-0 bg-gradient-to-br from-hc-teal via-[#07505e] to-hc-deep"
			/>
			{hasMedia ? null : (
				<div
					aria-hidden="true"
					className="-top-24 -right-16 -z-20 absolute size-72 rounded-full bg-hc-sun/35 blur-3xl"
				/>
			)}
			{imageUrl ? (
				// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
				<img
					src={imageUrl}
					alt=""
					className="-z-20 absolute inset-0 size-full object-cover"
					style={position}
				/>
			) : null}
			{videoUrl ? (
				<video
					className="hc-hero-video -z-20 absolute inset-0 size-full object-cover"
					autoPlay
					muted
					loop
					playsInline
					preload="metadata"
					aria-hidden="true"
					tabIndex={-1}
					style={position}
					{...(imageUrl ? { poster: imageUrl } : {})}
				>
					<source src={videoUrl} type={videoType ?? undefined} />
				</video>
			) : null}
			{hasMedia ? (
				<div
					aria-hidden="true"
					className="-z-10 absolute inset-0 bg-gradient-to-b from-hc-deep/10 via-hc-deep/55 to-hc-deep/95"
				/>
			) : null}

			<div className="flex flex-col gap-1">
				<p className="font-bold font-heading text-sm text-white/90">
					{dayLabel}
				</p>
				<p className="font-extrabold font-heading text-[2.6rem] leading-none tracking-tight sm:text-5xl">
					{time}
				</p>
				{series ? (
					<p className="mt-2 w-fit rounded-full bg-white/18 px-3 py-1 font-semibold text-sm backdrop-blur-sm">
						{series}
					</p>
				) : null}
			</div>
			<div className="mt-4 max-w-md">
				<Countdown startsAt={service.startsAt.toISOString()} />
			</div>
			<div className="mt-5 flex flex-wrap gap-2.5">
				<a
					href={YOUTUBE.liveUrl}
					target="_blank"
					rel="noopener noreferrer"
					className={WHITE}
				>
					Watch live
				</a>
				<Link href="/my/serving" className={GLASS}>
					Serve
				</Link>
				<Link href="/my/check-in" className={GLASS}>
					Check kids in
				</Link>
				{invite}
			</div>
		</section>
	);
}
