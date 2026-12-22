// Leader app — one sermon (docs/07 § 116): fix the title, series and part,
// add who preached, the Bible passage and topics, or hide it. Anything the
// sync left out (livestream, Short, second upload) can be shown from here.

import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { pillLink } from "@/components/big-tabs";
import { PAGE_TITLE } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { updateSermonFormAction } from "@/modules/media/actions";
import { SeriesPicker } from "@/modules/media/components/series-picker";
import { displayTitle } from "@/modules/media/library";
import { getSermonForLeader } from "@/modules/media/queries";
import { thumbUrl } from "@/modules/media/thumbnail";
import {
	Done,
	Field,
	Msg,
} from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sermon" };

const selectCls =
	"h-11 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs";

const KIND_NOTE = {
	livestream:
		"This looks like a livestream, so it isn't in the members app. Tick “Show in the app” if it's really a sermon video.",
	short: "This is a YouTube Short, so it isn't in the members app.",
	duplicate:
		"This is an earlier upload of a message that's on YouTube twice. The newer copy is the one in the app.",
} as const;

export default async function LeaderSermonPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.update")) notFound();
	const { id } = await params;
	const sp = await searchParams;
	const s = await getSermonForLeader(user, id);
	if (!s) notFound();
	const { timezone } = await getChurchPlace();
	const shown = s.kind === "message" && !s.hidden;
	return (
		<main className="flex w-full max-w-3xl flex-col gap-5">
			<BackLink href="/services/sermons">Sermons</BackLink>
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
				{/* biome-ignore lint/performance/noImgElement: YouTube's thumbnail CDN */}
				<img
					src={thumbUrl(s.youtubeId, "hqdefault")}
					alt=""
					className="aspect-video w-full rounded-2xl bg-muted object-cover sm:w-64"
				/>
				<div className="min-w-0 flex-1">
					<h1 className={PAGE_TITLE}>
						{s.title || displayTitle(s.youtubeTitle)}
					</h1>
					<p className="text-muted-foreground text-sm">
						On YouTube as “{s.youtubeTitle}” ·{" "}
						{formatInCampusTz(s.publishedAt, timezone, "date")}
					</p>
					<a
						href={`https://www.youtube.com/watch?v=${s.youtubeId}`}
						target="_blank"
						rel="noopener noreferrer"
						className={`${pillLink} mt-2`}
					>
						Open in YouTube <ExternalLink aria-hidden="true" />
					</a>
				</div>
			</div>
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			{s.kind !== "message" ? (
				<p className="rounded-xl bg-amber-50 p-3 text-amber-900 text-sm dark:bg-amber-950 dark:text-amber-100">
					{KIND_NOTE[s.kind]}
				</p>
			) : null}

			<form
				action={updateSermonFormAction}
				className="flex flex-col gap-4 rounded-2xl border bg-card p-4"
			>
				<input type="hidden" name="id" value={s.id} />
				<Field
					label="Title in the app"
					htmlFor="title"
					hint="Leave empty to use the YouTube title."
				>
					<Input
						id="title"
						name="title"
						defaultValue={s.title ?? ""}
						placeholder={displayTitle(s.youtubeTitle)}
						maxLength={160}
					/>
				</Field>
				<div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
					<Field label="Series" htmlFor="seriesId">
						<SeriesPicker
							choices={s.seriesChoices}
							value={s.seriesId ?? ""}
							className={selectCls}
						/>
					</Field>
					<Field label="Part" htmlFor="part">
						<Input
							id="part"
							name="part"
							type="number"
							min={1}
							max={99}
							defaultValue={s.part ?? ""}
						/>
					</Field>
				</div>
				<div className="grid gap-4 sm:grid-cols-2">
					<Field
						label="Who preached"
						htmlFor="speaker"
						hint="Shows under the title, e.g. Pastor Ryan."
					>
						<Input
							id="speaker"
							name="speaker"
							list="speakers"
							defaultValue={s.speaker ?? ""}
							maxLength={80}
						/>
						<datalist id="speakers">
							{s.speakerChoices.map((x) => (
								<option key={x} value={x} />
							))}
						</datalist>
					</Field>
					<Field label="Bible passage" htmlFor="passage" hint="e.g. Isaiah 9:6">
						<Input
							id="passage"
							name="passage"
							defaultValue={s.passage ?? ""}
							maxLength={80}
						/>
					</Field>
				</div>
				<Field
					label="Topics"
					htmlFor="topics"
					hint={`Separate with commas, e.g. Family, Prayer.${s.topicChoices.length ? ` Used before: ${s.topicChoices.slice(0, 10).join(", ")}.` : ""}`}
				>
					<Input
						id="topics"
						name="topics"
						defaultValue={s.topics.join(", ")}
						maxLength={400}
					/>
				</Field>
				<label className="flex min-h-11 items-center gap-3 font-medium">
					<input
						type="checkbox"
						name="show"
						value="1"
						defaultChecked={shown}
						className="size-5"
					/>
					Show in the app
				</label>
				<Button type="submit" className="w-fit">
					Save
				</Button>
			</form>
		</main>
	);
}
