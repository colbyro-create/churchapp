// One sermon series (docs/07 § 62): art, title, each week's topic, and
// "Add to weeks" so you set it up once for the whole run.
import { Archive, ArchiveRestore } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl } from "@/lib/storage/image-url";
import { isStorageConfigured } from "@/lib/storage/s3";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	areaCls,
	Done,
	Field,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { SeriesArt } from "@/modules/service-planning/components/series-art";
import { SeriesImagePicker } from "@/modules/service-planning/components/series-image-picker";
import {
	addSeriesToPlansFormAction,
	removePlanFromSeriesFormAction,
	setSeriesActiveFormAction,
	setSeriesTopicsFormAction,
	updateSeriesFormAction,
} from "@/modules/service-planning/series-actions";
import { getSeries } from "@/modules/service-planning/series-queries";
import { MAX_WEEKS, TOPIC_MAX } from "@/modules/service-planning/series-schema";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sermon series" };

export default async function SeriesPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.update")) notFound();
	const [{ id }, { msg, done }] = await Promise.all([params, searchParams]);
	const s = await getSeries(user, id);
	if (!s) notFound();
	const [{ timezone: tz }, url] = await Promise.all([
		getChurchPlace(),
		signedImageUrl(s.imageKey),
	]);
	const back = `/services/series/${s.id}`;
	const day = (d: Date) => formatInCampusTz(d, tz, "weekdayDate");

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-5">
			<Link
				href="/services/series"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Sermon series
			</Link>
			<div className="grid gap-4 sm:grid-cols-[16rem_1fr] sm:items-start">
				<div className="flex flex-col gap-2">
					<SeriesArt url={url} title={s.title} />
					{isStorageConfigured() ? (
						<SeriesImagePicker seriesId={s.id} hasImage={!!s.imageKey} />
					) : (
						<p className="text-muted-foreground text-xs">
							Series art can be added once picture storage is turned on.
						</p>
					)}
				</div>
				<div className="min-w-0">
					<h1 className="break-words font-extrabold font-heading text-2xl tracking-tight">
						{s.title}
					</h1>
					<p className="text-muted-foreground text-sm">
						{s.weeks.length
							? `${s.weeks.length} ${s.weeks.length === 1 ? "week" : "weeks"}`
							: "Not on any weeks yet"}
						{s.isActive ? "" : " · Archived"}
					</p>
					{s.description ? (
						<p className="mt-2 whitespace-pre-wrap break-words text-sm">
							{s.description}
						</p>
					) : null}
				</div>
			</div>

			<Done msg={done} />
			<Msg msg={msg} />

			<section className="flex flex-col gap-3 rounded-3xl border bg-card p-4">
				<h2 className="font-semibold">Weeks in this series</h2>
				{s.weeks.length === 0 ? (
					<p className="text-muted-foreground text-sm">
						Tick the weeks below to add this series to them.
					</p>
				) : (
					<form
						action={setSeriesTopicsFormAction}
						className="flex flex-col gap-3"
					>
						<input type="hidden" name="seriesId" value={s.id} />
						<input type="hidden" name="back" value={back} />
						<ol className="flex flex-col divide-y">
							{s.weeks.map((w, i) => (
								<li
									key={w.planId}
									className="grid gap-2 py-3 sm:grid-cols-[11rem_1fr_auto] sm:items-center"
								>
									<input type="hidden" name="planId" value={w.planId} />
									<Link
										href={`/services/${w.planId}`}
										className="min-w-0 hover:underline"
									>
										<span className="block font-medium text-sm">
											Week {i + 1} · {day(w.startsAt)}
										</span>
										<span className="block truncate text-muted-foreground text-xs">
											{w.typeName ?? w.title}
										</span>
									</Link>
									<input
										name={`topic-${w.planId}`}
										defaultValue={w.topic ?? ""}
										maxLength={TOPIC_MAX}
										placeholder="This week's topic"
										aria-label={`Topic for ${day(w.startsAt)}`}
										className={fieldCls}
									/>
									<Button
										type="submit"
										size="sm"
										variant="ghost"
										name="removePlanId"
										value={w.planId}
										formAction={removePlanFromSeriesFormAction}
										className="justify-self-start text-muted-foreground"
									>
										Remove
									</Button>
								</li>
							))}
						</ol>
						<div>
							<Button type="submit">Save topics</Button>
						</div>
					</form>
				)}
			</section>

			{s.isActive ? (
				<section className="flex flex-col gap-3 rounded-3xl border bg-card p-4">
					<h2 className="font-semibold">Add to weeks</h2>
					{s.candidates.length === 0 ? (
						<p className="text-muted-foreground text-sm">
							No upcoming plans to add. Make the plans first under Services.
						</p>
					) : (
						<form
							action={addSeriesToPlansFormAction}
							className="flex flex-col gap-3"
						>
							<input type="hidden" name="seriesId" value={s.id} />
							<input type="hidden" name="back" value={back} />
							<ul className="grid gap-1 sm:grid-cols-2">
								{s.candidates.map((c) => (
									<li key={c.planId}>
										<label className="flex min-h-11 items-center gap-3 rounded-lg px-2 hover:bg-muted/60">
											<input
												type="checkbox"
												name="planId"
												value={c.planId}
												className="size-5 shrink-0 accent-primary"
											/>
											<span className="min-w-0">
												<span className="block text-sm">{day(c.startsAt)}</span>
												<span className="block truncate text-muted-foreground text-xs">
													{c.typeName ?? c.title}
													{c.otherSeries ? ` · now: ${c.otherSeries}` : ""}
												</span>
											</span>
										</label>
									</li>
								))}
							</ul>
							<p className="text-muted-foreground text-xs">
								Up to {MAX_WEEKS} at a time. A week already in another series
								moves to this one.
							</p>
							<div>
								<Button type="submit">Add to ticked weeks</Button>
							</div>
						</form>
					)}
				</section>
			) : null}

			<details className="rounded-3xl border bg-card">
				<summary className="cursor-pointer px-4 py-3 font-semibold">
					Edit title & description
				</summary>
				<form
					action={updateSeriesFormAction}
					className="flex flex-col gap-4 border-t p-4"
				>
					<input type="hidden" name="id" value={s.id} />
					<Field label="Series title" htmlFor="title">
						<input
							id="title"
							name="title"
							required
							maxLength={120}
							defaultValue={s.title}
							className={fieldCls}
						/>
					</Field>
					<Field label="Description (optional)" htmlFor="description">
						<textarea
							id="description"
							name="description"
							maxLength={1000}
							defaultValue={s.description ?? ""}
							className={areaCls}
						/>
					</Field>
					<div>
						<Button type="submit">Save</Button>
					</div>
				</form>
			</details>

			<form action={setSeriesActiveFormAction}>
				<input type="hidden" name="id" value={s.id} />
				<input type="hidden" name="active" value={s.isActive ? "0" : "1"} />
				<Button type="submit" variant="outline" size="sm">
					{s.isActive ? (
						<>
							<Archive className="size-4" aria-hidden="true" />
							Archive series
						</>
					) : (
						<>
							<ArchiveRestore className="size-4" aria-hidden="true" />
							Restore series
						</>
					)}
				</Button>
				{s.isActive ? (
					<span className="ml-2 text-muted-foreground text-xs">
						Hides it from the picker. Weeks keep their art and title.
					</span>
				) : null}
			</form>
		</main>
	);
}
