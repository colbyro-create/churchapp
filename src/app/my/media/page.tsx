// Congregation app — Media: the latest message (plays right here), recent
// messages by series, Watch live, and the channel. Podcast comes later.
// Sermons come from the church's YouTube channel (src/modules/media).

import { CirclePlay, ExternalLink, MonitorPlay, Podcast } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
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
		<main className="flex flex-col gap-6">
			<div className="flex flex-wrap gap-2">
				<a
					href={YOUTUBE.liveUrl}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex h-11 items-center gap-2 rounded-full bg-hc-coral px-5 font-bold font-heading text-hc-deep text-sm shadow-sm hover:brightness-105"
				>
					<MonitorPlay className="size-4" aria-hidden="true" /> Watch live
				</a>
				<a
					href={YOUTUBE.channelUrl}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-5 font-semibold text-sm hover:bg-accent"
				>
					All messages on YouTube
					<ExternalLink className="size-4" aria-hidden="true" />
				</a>
			</div>

			{latest ? (
				<section className="flex flex-col gap-3">
					<h2 className="font-bold font-heading text-muted-foreground text-sm uppercase tracking-wider">
						Latest message
					</h2>
					<VideoPlayer id={latest.id} title={latest.title} />
					<div>
						<p className="font-extrabold font-heading text-xl">
							{latest.title}
						</p>
						<p className="text-muted-foreground text-sm">
							{day(latest.publishedAt)}
						</p>
					</div>
				</section>
			) : (
				<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground">
					{ok
						? "No messages posted yet — check back Sunday."
						: "We couldn't load messages right now. Try again in a little while, or watch on YouTube."}
				</p>
			)}

			{groups.map((g) => (
				<section key={g.series ?? "other"} className="flex flex-col gap-3">
					<h2 className="flex items-center gap-2 font-bold font-heading text-lg">
						<CirclePlay className="size-5 text-hc-coral" aria-hidden="true" />
						{g.series ?? "More messages"}
					</h2>
					<ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
						{g.videos.map((v) => (
							<li key={v.id}>
								<Link
									href={`/my/media/${v.id}`}
									className="flex flex-col gap-1.5 hover:opacity-90"
								>
									<VideoThumb id={v.id} />
									<span className="line-clamp-2 font-semibold text-sm leading-tight">
										{v.title}
									</span>
									<span className="text-muted-foreground text-xs">
										{day(v.publishedAt)}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</section>
			))}

			<section className="flex items-center gap-3 rounded-3xl border border-border border-dashed p-4">
				<Podcast className="size-6 shrink-0 text-hc-teal" aria-hidden="true" />
				<div className="min-w-0 flex-1">
					<p className="font-bold font-heading">Podcast</p>
					<p className="text-muted-foreground text-sm">
						Listen on the go — coming soon.
					</p>
				</div>
			</section>
		</main>
	);
}
