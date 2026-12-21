// One message (docs/07 § 116): plays in the app and remembers where you
// stopped; series and part, date, who preached, Bible passage and topics;
// Up next in the series, then the whole series in order.

import { BookOpen, ExternalLink, Mic, Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { ProgressPlayer } from "@/modules/media/components/progress-player";
import {
	SermonPicture,
	SermonRow,
	seriesLine,
	TopicChips,
} from "@/modules/media/components/sermon-ui";
import { getSermonDetail } from "@/modules/media/queries";
import { isVideoId } from "@/modules/media/youtube";
import { ShareLink } from "@/modules/sharing/components/share-link";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { id } = await params;
	const d = isVideoId(id) ? await getSermonDetail(null, id) : null;
	return { title: d?.sermon.title ?? "Message" };
}

export default async function MySermonPage({ params }: Props) {
	const { id } = await params;
	const user = await getCurrentUser();
	const d = isVideoId(id) ? await getSermonDetail(user, id) : null;
	if (!d) notFound();
	const { timezone } = await getChurchPlace();
	const s = d.sermon;
	const watch = `https://www.youtube.com/watch?v=${s.id}`;
	const line = seriesLine(s);
	return (
		<main className="flex flex-col gap-4">
			<BackLink href="/my/media">Sermons</BackLink>
			<ProgressPlayer
				videoId={s.id}
				sermonId={d.sermonId}
				title={s.title}
				startAt={d.startAt}
				track={can(user, "media.watch")}
			/>
			<div className="flex flex-col gap-1">
				{line && d.series ? (
					<Link
						href={`/my/media/series/${d.series.id}`}
						className="w-fit font-bold font-heading text-hc-accent text-sm hover:underline"
					>
						{line}
					</Link>
				) : null}
				<h1 className="font-extrabold font-heading text-2xl leading-tight sm:text-3xl">
					{s.title}
				</h1>
				<p className="text-muted-foreground text-sm">
					{formatInCampusTz(s.publishedAt, timezone, "long").replace(
						/ at .*/,
						"",
					)}
					{d.startAt ? " · Picking up where you left off" : ""}
				</p>
			</div>
			{s.speaker || s.passage ? (
				<dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
					{s.speaker ? (
						<div className="flex items-center gap-2">
							<Mic className="size-4 text-hc-accent" aria-hidden="true" />
							<dt className="sr-only">Speaker</dt>
							<dd className="font-medium">{s.speaker}</dd>
						</div>
					) : null}
					{s.passage ? (
						<div className="flex items-center gap-2">
							<BookOpen className="size-4 text-hc-accent" aria-hidden="true" />
							<dt className="sr-only">Bible passage</dt>
							<dd className="font-medium">{s.passage}</dd>
						</div>
					) : null}
				</dl>
			) : null}
			{s.topics.length ? (
				<TopicChips topics={s.topics.map((name) => ({ name }))} />
			) : null}
			{s.description ? (
				<p className="whitespace-pre-wrap text-sm">{s.description}</p>
			) : null}
			<div className="flex flex-wrap gap-2">
				<ShareLink url={watch} title={s.title} />
				<a
					href={watch}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex h-11 items-center gap-2 rounded-full border border-border px-4 font-medium text-base hover:bg-accent"
				>
					Open in YouTube <ExternalLink className="size-4" aria-hidden="true" />
				</a>
			</div>

			{d.next ? (
				<section className="mt-2 flex flex-col gap-2">
					<h2 className="font-extrabold font-heading text-lg">Up next</h2>
					<Link
						href={`/my/media/${d.next.id}`}
						className="hc-card group flex items-center gap-4 p-3"
					>
						<SermonPicture
							sermon={d.next}
							className="w-36 shrink-0 rounded-xl sm:w-48"
						/>
						<span className="min-w-0 flex-1">
							<span className="block font-bold font-heading text-hc-accent text-xs">
								{seriesLine(d.next)}
							</span>
							<span className="line-clamp-2 block font-bold font-heading leading-snug">
								{d.next.title}
							</span>
						</span>
						<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-coral text-hc-deep">
							<Play className="size-4 fill-current" aria-label="Play" />
						</span>
					</Link>
				</section>
			) : null}

			{d.more.length > 1 ? (
				<section className="mt-2 flex flex-col gap-2">
					<h2 className="font-extrabold font-heading text-lg">
						{d.series ? `All of ${d.series.title}` : "More messages"}
					</h2>
					<ol className="hc-card flex flex-col p-1.5">
						{d.more.map((x) => (
							<li key={x.id}>
								<SermonRow
									sermon={x}
									tz={timezone}
									showSeries={!d.series}
									current={x.id === s.id}
								/>
							</li>
						))}
					</ol>
				</section>
			) : null}
		</main>
	);
}
