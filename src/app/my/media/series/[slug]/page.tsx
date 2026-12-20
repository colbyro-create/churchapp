// One sermon series (docs/07 § 116): its art and every part in order, with
// ticks for the ones you've watched, so newcomers can start at part 1.

import { Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { SermonRow } from "@/modules/media/components/sermon-ui";
import { slugify } from "@/modules/media/library";
import { getSeriesDetail } from "@/modules/media/queries";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const s = await db.sermonSeries.findUnique({
		where: { id: (await params).slug },
		select: { title: true },
	});
	return { title: s?.title ?? "Series" };
}

export default async function MySeriesPage({ params }: Props) {
	const { slug } = await params;
	const user = await getCurrentUser();
	const s = await getSeriesDetail(user, slug);
	if (!s) {
		// Old links used the series name ("the-table").
		const all = await db.sermonSeries.findMany({
			select: { id: true, title: true },
		});
		const old = all.find((x) => slugify(x.title) === slug);
		if (old) redirect(`/my/media/series/${old.id}`);
		notFound();
	}
	const { timezone } = await getChurchPlace();
	const watched = s.parts.filter((p) => p.watched).length;
	const started = watched > 0 || s.parts.some((p) => p.progress != null);
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/media">Sermons</BackLink>
			<span className="relative block aspect-video overflow-hidden rounded-3xl bg-hc-deep shadow-lg">
				{/* biome-ignore lint/performance/noImgElement: signed storage link or YouTube CDN */}
				<img
					src={s.picture}
					alt=""
					className="absolute inset-0 size-full object-cover"
				/>
			</span>
			<div className="flex flex-col gap-1">
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					{s.title}
				</h1>
				<p className="text-muted-foreground">
					{s.parts.length} {s.parts.length === 1 ? "message" : "messages"}
					{watched ? ` · ${watched} watched` : ""}
				</p>
				{s.description ? (
					<p className="mt-1 whitespace-pre-wrap">{s.description}</p>
				) : null}
			</div>
			{s.resume ? (
				<Link
					href={`/my/media/${s.resume.id}`}
					className="inline-flex h-12 w-fit items-center gap-2 rounded-full bg-hc-coral px-6 font-bold font-heading text-hc-deep shadow"
				>
					<Play className="size-4 fill-current" aria-hidden="true" />
					{started
						? `Continue with ${s.resume.part != null ? `part ${s.resume.part}` : s.resume.title}`
						: "Start at the beginning"}
				</Link>
			) : null}
			<ol className="hc-card flex flex-col p-1.5">
				{s.parts.map((p) => (
					<li key={p.id}>
						<SermonRow sermon={p} tz={timezone} showSeries={false} />
					</li>
				))}
			</ol>
		</main>
	);
}
