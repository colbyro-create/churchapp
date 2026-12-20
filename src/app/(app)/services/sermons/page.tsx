// Leader app — Sermons (docs/07 § 116): every upload the app has copied
// from YouTube, newest first, with what the members app does with it.
// It fills itself; leaders only tidy (series, speaker, passage, topics,
// hide) and choose how many series the members app shows.

import { MonitorPlay, RefreshCw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { pillLink } from "@/components/big-tabs";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	checkYouTubeNowFormAction,
	setSeriesShownFormAction,
} from "@/modules/media/actions";
import {
	type LeaderSermonRow,
	listSermonsForLeader,
} from "@/modules/media/queries";
import { SERIES_SHOWN_CHOICES } from "@/modules/media/sermon-rules";
import { kickSermonSync } from "@/modules/media/sync";
import { thumbUrl } from "@/modules/media/thumbnail";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sermons" };

const selectCls =
	"h-11 rounded-full border border-border bg-background px-4 text-base";

type Filter = "app" | "hidden" | "all";

function status(r: LeaderSermonRow): { label: string; cls: string } {
	if (r.kind === "livestream")
		return {
			label: "Livestream · not shown",
			cls: "bg-muted text-muted-foreground",
		};
	if (r.kind === "short")
		return {
			label: "Short · not shown",
			cls: "bg-muted text-muted-foreground",
		};
	if (r.kind === "duplicate")
		return {
			label: "Second upload · not shown",
			cls: "bg-muted text-muted-foreground",
		};
	if (r.hidden)
		return {
			label: "Hidden by you",
			cls: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
		};
	if (!r.shown)
		return {
			label: "Older · not shown",
			cls: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
		};
	return {
		label: "In the app",
		cls: "bg-cyan-100 text-cyan-900 dark:bg-cyan-950 dark:text-cyan-100",
	};
}

export default async function LeaderSermonsPage({
	searchParams,
}: {
	searchParams: Promise<{ show?: string; msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.update")) notFound();
	await kickSermonSync();
	const sp = await searchParams;
	const filter: Filter =
		sp.show === "hidden" || sp.show === "all" ? sp.show : "app";
	const [list, { timezone }] = await Promise.all([
		listSermonsForLeader(user),
		getChurchPlace(),
	]);
	const rows = list.rows.filter((r) =>
		filter === "all"
			? true
			: filter === "app"
				? r.kind === "message" && !r.hidden && r.shown
				: !(r.kind === "message" && !r.hidden && r.shown),
	);
	const inApp = list.rows.filter(
		(r) => r.kind === "message" && !r.hidden && r.shown,
	).length;
	const tab = (f: Filter, label: string) => (
		<Link
			href={f === "app" ? "/services/sermons" : `/services/sermons?show=${f}`}
			aria-current={filter === f ? "page" : undefined}
			className={`inline-flex h-11 items-center rounded-full px-4 font-semibold text-sm ${
				filter === f
					? "bg-hc-teal-dark text-white dark:bg-hc-teal dark:text-hc-deep"
					: "border border-border bg-card hover:bg-muted"
			}`}
		>
			{label}
		</Link>
	);

	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href="/services">Services</BackLink>
			<div className="flex flex-wrap items-end gap-3">
				<div className="min-w-0 flex-1">
					<h1 className="font-extrabold font-heading text-2xl tracking-tight">
						Sermons
					</h1>
					<p className="text-muted-foreground text-sm">
						New videos on YouTube show up in the members app on their own.
						Livestreams and Shorts never do.
					</p>
				</div>
				<Link href="/my/media" className={pillLink}>
					<MonitorPlay aria-hidden="true" />
					See it in the app
				</Link>
				<form action={checkYouTubeNowFormAction}>
					<Button type="submit" variant="outline">
						<RefreshCw aria-hidden="true" />
						Check YouTube now
					</Button>
				</form>
			</div>
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />

			<section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border bg-card p-4">
				<p className="min-w-0 flex-1 text-sm">
					<span className="font-semibold">{inApp} messages in the app.</span>{" "}
					<span className="text-muted-foreground">
						{list.lastSyncAt
							? `Last checked YouTube ${formatInCampusTz(list.lastSyncAt, timezone, "long")}${list.lastSyncOk ? "" : " (couldn't reach YouTube)"}.`
							: "Not checked yet."}
					</span>
				</p>
				<form
					action={setSeriesShownFormAction}
					className="flex flex-wrap items-center gap-2"
				>
					<label htmlFor="count" className="font-medium text-sm">
						Show in the app
					</label>
					<select
						id="count"
						name="count"
						defaultValue={String(list.seriesShown)}
						className={selectCls}
					>
						{SERIES_SHOWN_CHOICES.map((n) => (
							<option key={n} value={n}>
								{n ? `The last ${n} series` : "Every series"}
							</option>
						))}
					</select>
					<Button type="submit" variant="outline">
						Save
					</Button>
				</form>
			</section>

			<div className="flex flex-wrap gap-2">
				{tab("app", "In the app")}
				{tab("hidden", "Not shown")}
				{tab("all", "Everything")}
			</div>

			{rows.length === 0 ? (
				<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground text-sm">
					Nothing here.
				</p>
			) : (
				<ul className="flex flex-col divide-y rounded-2xl border bg-card">
					{rows.map((r) => {
						const st = status(r);
						return (
							<li key={r.id}>
								<Link
									href={`/services/sermons/${r.id}`}
									className="flex items-center gap-3 p-3 hover:bg-muted/50"
								>
									{/* biome-ignore lint/performance/noImgElement: YouTube's thumbnail CDN */}
									<img
										src={thumbUrl(r.youtubeId, "hqdefault")}
										alt=""
										loading="lazy"
										className="aspect-video w-28 shrink-0 rounded-lg bg-muted object-cover sm:w-36"
									/>
									<span className="min-w-0 flex-1">
										<span className="block break-words font-semibold leading-snug">
											{r.title}
										</span>
										<span className="block text-muted-foreground text-sm">
											{[
												formatInCampusTz(r.publishedAt, timezone, "date"),
												r.seriesTitle
													? `${r.seriesTitle}${r.part != null ? ` · Part ${r.part}` : ""}`
													: r.kind === "message"
														? "Single message"
														: null,
												r.speaker,
											]
												.filter(Boolean)
												.join(" · ")}
										</span>
										<span
											className={`mt-1 inline-block rounded-full px-2.5 py-0.5 font-semibold text-xs ${st.cls}`}
										>
											{st.label}
										</span>
									</span>
								</Link>
							</li>
						);
					})}
				</ul>
			)}
		</main>
	);
}
