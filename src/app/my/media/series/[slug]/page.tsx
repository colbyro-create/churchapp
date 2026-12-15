// One sermon series (docs/07 § 99): its cover and every part in order, so
// newcomers can start at part 1. Also "Single messages" and "Full services".

import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getChurchPlace } from "@/modules/calendar/queries";
import { MessageRow, Picture } from "@/modules/media/components/library-ui";
import {
	buildLibrary,
	findCollection,
	partNumber,
	shortDay,
	spanText,
} from "@/modules/media/library";
import { getSermons, YOUTUBE } from "@/modules/media/sermons";
import { bestThumbnail } from "@/modules/media/thumbnail";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
	const { videos } = await getSermons();
	return findCollection(buildLibrary(videos), slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const c = await load((await params).slug);
	return { title: c?.name ?? "Series" };
}

export default async function MySeriesPage({ params }: Props) {
	const c = await load((await params).slug);
	if (!c) notFound();
	const { timezone } = await getChurchPlace();
	const cover = await bestThumbnail(c.coverId, "maxresdefault");
	const times = c.videos.map((v) => v.publishedAt.getTime());
	const n = c.videos.length;
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/media">Sermons</BackLink>
			<div className="flex flex-col gap-4 md:flex-row md:items-end md:gap-6">
				<Picture
					id={c.coverId}
					src={cover ?? undefined}
					className="rounded-3xl shadow-lg md:w-[28rem]"
				/>
				<div>
					<h1 className="font-extrabold font-heading text-3xl tracking-tight">
						{c.name}
					</h1>
					<p className="text-muted-foreground">
						{n} message{n === 1 ? "" : "s"} ·{" "}
						{spanText(
							new Date(Math.min(...times)),
							new Date(Math.max(...times)),
							timezone,
						)}
					</p>
					{c.numbered ? (
						<p className="mt-1 text-muted-foreground text-sm">
							New here? Start with the first one.
						</p>
					) : null}
				</div>
			</div>
			<ol className="hc-card flex flex-col p-1.5">
				{c.videos.map((v) => (
					<li key={v.id}>
						<MessageRow
							video={v}
							date={shortDay(v.publishedAt, timezone)}
							part={c.numbered ? partNumber(v.title) : null}
						/>
					</li>
				))}
			</ol>
			<a
				href={YOUTUBE.channelUrl}
				target="_blank"
				rel="noopener noreferrer"
				className="inline-flex h-11 w-fit items-center gap-2 rounded-full border border-border px-4 font-medium hover:bg-muted"
			>
				Older messages on YouTube
				<ExternalLink className="size-4" aria-hidden="true" />
			</a>
		</main>
	);
}
