// Congregation app — Media (docs/07 § 34–35): the latest message playing
// right here, Watch live, then each sermon series as a swipeable row.
// Sermons come from the church's YouTube channel (src/modules/media).

import { ExternalLink, MonitorPlay, Podcast } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { Section } from "@/modules/congregation/components/ui";
import {
	VideoPlayer,
	VideoThumb,
} from "@/modules/media/components/video-player";
import { getSermons, YOUTUBE } from "@/modules/media/sermons";
import { groupBySeries } from "@/modules/media/youtube";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Media" };

export default async function MyMediaPage() {
	const [{ videos, ok }, { timezone }] = await Promise.all([
		getSermons(),
		getChurchPlace(),
	]);
	const [latest, ...rest] = videos;
	const groups = groupBySeries(rest);
	const day = (d: Date) =>
		formatInCampusTz(d, timezone, "long").replace(/ at .*/, "");

	return (
		<main className="flex flex-col gap-7">
			<header className="flex items-end justify-between gap-3">
				<div>
					<h1 className="font-extrabold font-heading text-3xl tracking-tight">
						Media
					</h1>
					<p className="text-muted-foreground text-sm">
						Sermons to watch, share and come back to.
					</p>
				</div>
				<a
					href={YOUTUBE.liveUrl}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-hc-coral px-4 font-bold font-heading text-hc-deep text-sm shadow-sm hover:brightness-105"
				>
					<MonitorPlay className="size-4" aria-hidden="true" /> Watch live
				</a>
			</header>

			{latest ? (
				<section className="hc-card overflow-hidden">
					<VideoPlayer id={latest.id} title={latest.title} flat />
					<div className="p-4">
						<p className="font-bold font-heading text-hc-coral text-xs uppercase tracking-widest">
							Latest message
							{latest.series ? ` · ${latest.series}` : ""}
						</p>
						<p className="mt-1 font-extrabold font-heading text-xl">
							{latest.title}
						</p>
						<p className="text-muted-foreground text-sm">
							{day(latest.publishedAt)}
						</p>
					</div>
				</section>
			) : (
				<p className="hc-card p-8 text-center text-muted-foreground">
					{ok
						? "No messages posted yet — check back Sunday."
						: "We couldn't load messages right now. Try again in a little while, or watch on YouTube."}
				</p>
			)}

			{groups.map((g) => (
				<Section key={g.series ?? "other"} title={g.series ?? "More messages"}>
					<ul className="hc-scroll-row -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 lg:grid-cols-4">
						{g.videos.map((v) => (
							<li key={v.id} className="w-56 shrink-0 md:w-auto">
								<Link
									href={`/my/media/${v.id}`}
									className="flex flex-col gap-2 hover:opacity-90"
								>
									<VideoThumb id={v.id} className="shadow-md" />
									<span className="line-clamp-2 font-bold font-heading text-sm leading-snug">
										{v.title}
									</span>
									<span className="-mt-1 text-muted-foreground text-xs">
										{day(v.publishedAt)}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</Section>
			))}

			<div className="grid gap-3 sm:grid-cols-2">
				<a
					href={YOUTUBE.channelUrl}
					target="_blank"
					rel="noopener noreferrer"
					className="hc-card flex items-center gap-3 p-4 transition hover:shadow-lg"
				>
					<span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-hc-coral text-white">
						<ExternalLink className="size-5" aria-hidden="true" />
					</span>
					<span>
						<span className="block font-extrabold font-heading">
							All messages
						</span>
						<span className="text-muted-foreground text-sm">
							On our YouTube channel
						</span>
					</span>
				</a>
				<div className="hc-card flex items-center gap-3 p-4">
					<span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-hc-teal text-white">
						<Podcast className="size-5" aria-hidden="true" />
					</span>
					<span>
						<span className="block font-extrabold font-heading">Podcast</span>
						<span className="text-muted-foreground text-sm">
							Listen on the go — coming soon
						</span>
					</span>
				</div>
			</div>
		</main>
	);
}
