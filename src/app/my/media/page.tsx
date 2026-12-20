// Congregation app — Sermons (docs/07 § 116, Option A): the newest message
// big at the top, Continue watching, Series, Topics and Recently added.
// Filled every week from the church's YouTube uploads (never the
// livestream), see src/modules/media/sync.ts.

import { Play, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	SeriesTile,
	SermonRow,
	SermonTile,
	Shelf,
	seriesLine,
	shortDate,
	TopicChips,
} from "@/modules/media/components/sermon-ui";
import { getSermonLibrary } from "@/modules/media/queries";
import { YOUTUBE } from "@/modules/media/sermons";
import { kickSermonSync } from "@/modules/media/sync";
import { thumbUrl } from "@/modules/media/thumbnail";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sermons" };

const WEEK_MS = 7 * 86_400_000;

export default async function MySermonsPage() {
	await kickSermonSync();
	const user = await getCurrentUser();
	const [lib, { timezone }] = await Promise.all([
		getSermonLibrary(user),
		getChurchPlace(),
	]);
	const latest = lib.latest;
	const isNew = latest && Date.now() - latest.publishedAt.getTime() < WEEK_MS;

	return (
		<main className="flex flex-col gap-8">
			<div className="flex items-center justify-between gap-3">
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Sermons
				</h1>
				<Link
					href="/my/media/search"
					aria-label="Search sermons"
					className="flex size-11 items-center justify-center rounded-full bg-muted transition hover:brightness-95"
				>
					<Search className="size-5" aria-hidden="true" />
				</Link>
			</div>

			{latest ? (
				<Link
					href={`/my/media/${latest.id}`}
					className="group relative block overflow-hidden rounded-3xl bg-hc-deep shadow-lg"
				>
					<span className="relative block aspect-video max-h-[60vh] w-full sm:aspect-[21/9]">
						{/* biome-ignore lint/performance/noImgElement: YouTube's thumbnail CDN */}
						<img
							src={lib.latestPicture ?? thumbUrl(latest.id, "hqdefault")}
							alt=""
							className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-105"
						/>
						<span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
					</span>
					<span className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-4 text-white sm:p-7">
						<span className="w-fit rounded-full bg-hc-coral px-3 py-1 font-bold font-heading text-hc-deep text-xs">
							{isNew ? "New this week" : "Latest message"} ·{" "}
							{shortDate(latest.publishedAt, timezone)}
						</span>
						{seriesLine(latest) ? (
							<span className="font-bold font-heading text-sm text-white/85">
								{seriesLine(latest)}
							</span>
						) : null}
						<span className="font-extrabold font-heading text-2xl leading-tight sm:text-4xl">
							{latest.title}
						</span>
						{latest.speaker ? (
							<span className="text-sm text-white/85">{latest.speaker}</span>
						) : null}
						<span className="mt-2 inline-flex h-11 w-fit items-center gap-2 rounded-full bg-white px-5 font-bold font-heading text-hc-deep">
							<Play className="size-4 fill-current" aria-hidden="true" />
							{latest.progress != null ? "Keep watching" : "Watch"}
						</span>
					</span>
				</Link>
			) : (
				<p className="hc-card p-8 text-center text-muted-foreground">
					{lib.lastSyncOk
						? "No messages posted yet. Check back soon."
						: "We couldn't load messages right now. Try again in a little while."}
				</p>
			)}

			{lib.continueWatching.length ? (
				<Shelf title="Continue watching">
					{lib.continueWatching.map((s) => (
						<SermonTile key={s.id} sermon={s} tz={timezone} />
					))}
				</Shelf>
			) : null}

			{lib.series.length ? (
				<Shelf
					title="Series"
					href={lib.series.length > 2 ? "/my/media/series" : undefined}
				>
					{lib.series.map((s) => (
						<SeriesTile key={s.id} series={s} tz={timezone} />
					))}
				</Shelf>
			) : null}

			{lib.topics.length ? (
				<section className="flex flex-col gap-2.5">
					<h2 className="font-extrabold font-heading text-xl">Topics</h2>
					<TopicChips topics={lib.topics.slice(0, 12)} />
				</section>
			) : null}

			{lib.recent.length ? (
				<section className="flex flex-col gap-2.5">
					<h2 className="font-extrabold font-heading text-xl">
						Recently added
					</h2>
					<ol className="hc-card flex flex-col p-1.5">
						{lib.recent.map((s) => (
							<li key={s.id}>
								<SermonRow sermon={s} tz={timezone} />
							</li>
						))}
					</ol>
				</section>
			) : null}

			<a
				href={YOUTUBE.channelUrl}
				target="_blank"
				rel="noopener noreferrer"
				className="mx-auto inline-flex h-11 items-center rounded-full border border-border px-5 font-bold font-heading text-sm hover:bg-muted"
			>
				Older messages on YouTube
			</a>
		</main>
	);
}
