// One message from the church's YouTube channel, playing in the app.

import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { MessageRow } from "@/modules/media/components/library-ui";
import { VideoPlayer } from "@/modules/media/components/video-player";
import {
	buildLibrary,
	collectionOf,
	displayTitle,
	partNumber,
	shortDay,
} from "@/modules/media/library";
import { getSermon, getSermons } from "@/modules/media/sermons";
import { isVideoId } from "@/modules/media/youtube";
import { ShareLink } from "@/modules/sharing/components/share-link";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { id } = await params;
	const v = isVideoId(id) ? await getSermon(id) : null;
	return { title: v ? displayTitle(v.title) : "Message" };
}

export default async function MySermonPage({ params }: Props) {
	const { id } = await params;
	// Only videos from the church's own channel feed.
	const raw = isVideoId(id) ? await getSermon(id) : null;
	if (!raw) notFound();
	const [{ timezone }, { videos }] = await Promise.all([
		getChurchPlace(),
		getSermons(),
	]);
	// Same date as the list (first upload of a message posted twice).
	const v = videos.find((x) => x.id === raw.id) ?? raw;
	// The series (or collection) this message sits in, for "More in …".
	const coll = collectionOf(buildLibrary(videos), v.id);
	const numbered = coll && coll.slug !== "messages" && coll.slug !== "services";
	const part = numbered ? partNumber(v.title) : null;
	const watch = `https://www.youtube.com/watch?v=${v.id}`;
	return (
		<main className="flex flex-col gap-4">
			<BackLink href="/my/media">Sermons</BackLink>
			<VideoPlayer id={v.id} title={displayTitle(v.title)} />
			<div>
				{coll ? (
					<Link
						href={`/my/media/series/${coll.slug}`}
						className="font-bold font-heading text-hc-accent text-sm hover:underline"
					>
						{part != null ? `Part ${part} · ` : ""}
						{coll.name}
					</Link>
				) : null}
				<h1 className="font-extrabold font-heading text-2xl">
					{displayTitle(v.title)}
				</h1>
				<p className="text-muted-foreground text-sm">
					{formatInCampusTz(v.publishedAt, timezone, "long").replace(
						/ at .*/,
						"",
					)}
				</p>
			</div>
			{v.description ? (
				<p className="whitespace-pre-wrap text-sm">{v.description}</p>
			) : null}
			<div className="flex flex-wrap gap-2">
				<ShareLink url={watch} title={v.title} />
				<a
					href={watch}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex h-11 items-center gap-2 rounded-full border border-border px-4 font-medium text-base hover:bg-accent"
				>
					Open in YouTube <ExternalLink className="size-4" aria-hidden="true" />
				</a>
			</div>
			{coll && coll.videos.length > 1 ? (
				<section className="mt-2 flex flex-col gap-2">
					<h2 className="font-extrabold font-heading text-lg">
						More in {coll.name}
					</h2>
					<ol className="hc-card flex flex-col p-1.5">
						{coll.videos.map((x) => (
							<li key={x.id}>
								<MessageRow
									video={x}
									date={shortDay(x.publishedAt, timezone)}
									part={numbered ? partNumber(x.title) : null}
									current={x.id === v.id}
								/>
							</li>
						))}
					</ol>
				</section>
			) : null}
		</main>
	);
}
