// One message from the church's YouTube channel, playing in the app.

import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { VideoPlayer } from "@/modules/media/components/video-player";
import { getSermon } from "@/modules/media/sermons";
import { isVideoId } from "@/modules/media/youtube";
import { ShareLink } from "@/modules/sharing/components/share-link";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { id } = await params;
	const v = isVideoId(id) ? await getSermon(id) : null;
	return { title: v?.title ?? "Message" };
}

export default async function MySermonPage({ params }: Props) {
	const { id } = await params;
	// Only videos from the church's own channel feed.
	const v = isVideoId(id) ? await getSermon(id) : null;
	if (!v) notFound();
	const { timezone } = await getChurchPlace();
	const watch = `https://www.youtube.com/watch?v=${v.id}`;
	return (
		<main className="flex flex-col gap-4">
			<Link
				href="/my/media"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Media
			</Link>
			<VideoPlayer id={v.id} title={v.title} />
			<div>
				{v.series ? (
					<p className="font-bold font-heading text-hc-coral text-xs uppercase tracking-widest">
						{v.series}
					</p>
				) : null}
				<h1 className="font-extrabold font-heading text-2xl">{v.title}</h1>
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
					className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 font-medium text-sm hover:bg-accent"
				>
					Open in YouTube <ExternalLink className="size-4" aria-hidden="true" />
				</a>
			</div>
		</main>
	);
}
