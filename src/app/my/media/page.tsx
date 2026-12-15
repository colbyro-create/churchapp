// Congregation app — Sermons (docs/07 § 34, library layout § 99): Watch
// live banner, the latest message, every series as a cover (tap → its parts
// in order), single messages and full Sunday services. Sermons come from the
// church's YouTube channel (src/modules/media).

import { ExternalLink, MonitorPlay, Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { dayOf, dayTitle } from "@/modules/calendar/grid";
import { getChurchPlace } from "@/modules/calendar/queries";
import { Section } from "@/modules/congregation/components/ui";
import {
	MessageRow,
	Picture,
	SeriesCover,
} from "@/modules/media/components/library-ui";
import {
	buildLibrary,
	displayTitle,
	LIVE_TIME,
	nextSunday,
	SERVICES_SLUG,
	SINGLES_SLUG,
	shortDay,
	spanText,
} from "@/modules/media/library";
import { getSermons, YOUTUBE } from "@/modules/media/sermons";
import { bestThumbnails } from "@/modules/media/thumbnail";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sermons" };

const CURRENT_DAYS = 28;

export default async function MySermonsPage() {
	const [{ videos, ok }, { timezone }] = await Promise.all([
		getSermons(),
		getChurchPlace(),
	]);
	const lib = buildLibrary(videos);
	const now = new Date();
	const today = dayOf(now, timezone);
	const sunday = nextSunday(today);
	const [current, ...older] = lib.series;
	const isCurrent =
		current &&
		now.getTime() - current.last.getTime() < CURRENT_DAYS * 86_400_000;
	const pics = await bestThumbnails(
		[
			lib.latest?.id,
			...lib.series.map((s) => s.coverId),
			lib.singles[0]?.id,
		].filter((id): id is string => Boolean(id)),
		"maxresdefault",
	);
	const day = (d: Date) => shortDay(d, timezone);

	return (
		<main className="flex flex-col gap-7">
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Sermons
			</h1>

			<a
				href={YOUTUBE.liveUrl}
				target="_blank"
				rel="noopener noreferrer"
				className="flex items-center gap-3 rounded-3xl bg-gradient-to-r from-hc-deep to-hc-teal p-4 text-white shadow-md transition hover:brightness-110"
			>
				<span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 max-sm:hidden">
					<MonitorPlay className="size-5" aria-hidden="true" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block whitespace-nowrap font-extrabold font-heading">
						Live Sundays · {LIVE_TIME}
					</span>
					<span className="text-sm text-white/85">
						{sunday === today ? "Today" : `Next: Sun, ${shortYmd(sunday)}`}
					</span>
				</span>
				<span className="inline-flex h-11 shrink-0 items-center rounded-full bg-hc-coral px-4 font-bold font-heading text-hc-deep text-sm">
					Watch live
				</span>
			</a>

			{lib.latest ? (
				<Section title="Latest">
					<Link
						href={`/my/media/${lib.latest.id}`}
						className="hc-card group flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-5"
					>
						<Picture
							id={lib.latest.id}
							src={pics.get(lib.latest.id)}
							className="rounded-2xl sm:w-72"
						/>
						<span className="flex min-w-0 flex-1 flex-col gap-1 px-1 pb-1">
							<span className="font-extrabold font-heading text-xl leading-tight">
								{displayTitle(lib.latest.title)}
							</span>
							<span className="text-muted-foreground text-sm">
								{dayTitle(dayOf(lib.latest.publishedAt, timezone))}
								{lib.latest.series ? ` · ${lib.latest.series}` : ""}
							</span>
							<span className="mt-2 inline-flex h-11 w-fit items-center gap-2 rounded-full bg-hc-coral px-5 font-bold font-heading text-hc-deep">
								<Play className="size-4 fill-current" aria-hidden="true" />
								Play
							</span>
						</span>
					</Link>
				</Section>
			) : (
				<p className="hc-card p-8 text-center text-muted-foreground">
					{ok
						? "No messages posted yet. Check back Sunday."
						: "We couldn't load messages right now. Try again in a little while, or watch on YouTube."}
				</p>
			)}

			{lib.series.length || lib.singles.length ? (
				<Section title="Series">
					<ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-4 md:grid-cols-3">
						{current ? (
							<li className="col-span-2 md:row-span-2">
								<SeriesCover
									href={`/my/media/series/${current.slug}`}
									name={current.name}
									meta={`${count(current.videos.length)} · ${spanText(current.first, current.last, timezone)}`}
									coverId={current.coverId}
									src={pics.get(current.coverId)}
									current={Boolean(isCurrent)}
									big
								/>
							</li>
						) : null}
						{older.map((s) => (
							<li key={s.slug}>
								<SeriesCover
									href={`/my/media/series/${s.slug}`}
									name={s.name}
									meta={count(s.videos.length)}
									coverId={s.coverId}
									src={pics.get(s.coverId)}
								/>
							</li>
						))}
						{lib.singles.length ? (
							<li>
								<SeriesCover
									href={`/my/media/series/${SINGLES_SLUG}`}
									name="Single messages"
									meta={count(lib.singles.length)}
									coverId={lib.singles[0].id}
									src={pics.get(lib.singles[0].id)}
								/>
							</li>
						) : null}
					</ul>
				</Section>
			) : null}

			{lib.services.length ? (
				<Section
					title="Full services"
					href={
						lib.services.length > 2
							? `/my/media/series/${SERVICES_SLUG}`
							: undefined
					}
				>
					<div className="hc-card flex flex-col p-1.5">
						{lib.services.slice(0, 2).map((v) => (
							<MessageRow key={v.id} video={v} date={day(v.publishedAt)} />
						))}
					</div>
				</Section>
			) : null}

			<a
				href={YOUTUBE.channelUrl}
				target="_blank"
				rel="noopener noreferrer"
				className="hc-card flex items-center gap-3 p-4 transition hover:shadow-lg"
			>
				<span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-hc-coral text-hc-deep">
					<ExternalLink className="size-5" aria-hidden="true" />
				</span>
				<span>
					<span className="block font-extrabold font-heading">
						Older messages
					</span>
					<span className="text-muted-foreground text-sm">
						Everything on our YouTube channel
					</span>
				</span>
			</a>
		</main>
	);
}

/** "2026-12-20" → "Dec 20". */
function shortYmd(d: string) {
	return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
}

function count(n: number) {
	return `${n} message${n === 1 ? "" : "s"}`;
}
