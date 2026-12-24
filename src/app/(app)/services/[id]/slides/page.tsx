// Slides tab of a service plan (docs/07 § 125): build what Heart City
// Present shows — song lyrics from the library, verses, sermon points and
// announcements, each with an optional backdrop and a note for the band.
import { ExternalLink, MonitorPlay, NotebookPen, Tablet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bigTab, bigTabsRow } from "@/components/big-tabs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	createSongForItemFormAction,
	linkItemSongFormAction,
	saveItemSlidesFormAction,
	setPlanBackdropFormAction,
} from "@/modules/present/actions";
import { BackdropPreview } from "@/modules/present/components/backdrop-tile";
import { EsvFill } from "@/modules/present/components/esv-fill";
import { SlideThumb } from "@/modules/present/components/slide-thumb";
import { textareaClass } from "@/modules/present/components/song-form";
import { getSlidesEditor } from "@/modules/present/queries";
import { TRANSLATIONS } from "@/modules/present/schema";
import {
	Done,
	Field,
	Msg,
} from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Slides" };

const selectClass =
	"h-11 w-full rounded-md border border-input bg-transparent px-2 text-base";

const KIND_LABEL: Record<string, string> = {
	song: "Song",
	scripture: "Scripture",
	segment: "Segment",
	note: "Note",
	announcement: "Announcement",
	header: "Section",
	media: "Media",
};

export default async function SlidesPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ item?: string; msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const { id } = await params;
	const sp = await searchParams;
	const data = await getSlidesEditor(user, id);
	if (!data) notFound();
	const { plan, deck, songs, backdrops } = data;
	const edit = can(user, "present.edit");
	const here = `/services/${plan.id}/slides`;
	const items = plan.items.filter((i) => i.itemType !== "header");
	const selected =
		plan.items.find((i) => i.id === sp.item && i.itemType !== "header") ??
		items[0];
	const cue = selected ? deck.cues.find((c) => c.id === selected.id) : null;
	const itemHere = selected ? `${here}?item=${selected.id}` : here;
	const cueById = new Map(deck.cues.map((c) => [c.id, c]));
	const library = deck.library;
	const showNow = selected?.slides?.announcements
		? "announcements"
		: selected?.slides?.mediaId
			? "media"
			: "words";

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: `/services/${plan.id}`, label: "Plan" }}
				title={`Slides · ${deck.title}`}
				description={deck.when}
				actions={
					<Button asChild>
						<a href={`/present/${plan.id}`} target="_blank" rel="noopener">
							<MonitorPlay className="size-4" aria-hidden="true" />
							Open in Present
						</a>
					</Button>
				}
			/>
			<nav className={bigTabsRow} aria-label="Plan">
				{(
					[
						["order", "Order", `/services/${plan.id}`],
						["teams", "Team", `/services/${plan.id}?tab=teams`],
						["slides", "Slides", here],
						[
							"connections",
							"Connections",
							`/services/${plan.id}?tab=connections`,
						],
						["invite", "Invite", `/services/${plan.id}?tab=invite`],
					] as const
				).map(([key, label, href]) => (
					<Link
						key={key}
						href={href}
						aria-current={key === "slides" ? "page" : undefined}
						className={bigTab(key === "slides")}
					>
						{label}
					</Link>
				))}
			</nav>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<form
				action={setPlanBackdropFormAction}
				className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4"
			>
				<input type="hidden" name="planId" value={plan.id} />
				<input type="hidden" name="back" value={itemHere} />
				<label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm">
					<span className="font-medium">Backdrop for this service</span>
					<select
						name="backdropId"
						defaultValue={deck.planBackdropId ?? ""}
						className={selectClass}
						disabled={!edit}
					>
						<option value="">
							Church default
							{deck.defaultBackdropId
								? ` (${backdrops.rows.find((b) => b.id === deck.defaultBackdropId)?.name ?? "set"})`
								: " (plain dark)"}
						</option>
						{backdrops.backdrops.map((b) => (
							<option key={b.id} value={b.id}>
								{b.name}
								{b.kind === "video" ? " · motion" : ""}
							</option>
						))}
					</select>
				</label>
				{edit ? (
					<Button type="submit" variant="outline">
						Save
					</Button>
				) : null}
				<Button asChild variant="ghost">
					<Link href="/services/media">Media library</Link>
				</Button>
			</form>

			{items.length === 0 ? (
				<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground text-sm">
					This plan has no items yet. Add songs, scripture and more on the Order
					tab first.
				</p>
			) : (
				<div className="grid gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
					<ol className="flex flex-col gap-1 rounded-2xl border bg-card p-2">
						{plan.items.map((i) => {
							if (i.itemType === "header") {
								return (
									<li
										key={i.id}
										className="px-3 pt-3 pb-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide"
									>
										{i.title}
									</li>
								);
							}
							const c = cueById.get(i.id);
							const count = c?.slides.length ?? 0;
							const active = i.id === selected?.id;
							return (
								<li key={i.id}>
									<Link
										href={`${here}?item=${i.id}`}
										aria-current={active ? "true" : undefined}
										className={`flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm ${active ? "bg-[#016E82] text-white" : "hover:bg-muted"}`}
									>
										<span className="min-w-0">
											<span className="block truncate font-medium">
												{i.title}
											</span>
											<span
												className={`block text-xs ${active ? "text-white/80" : "text-muted-foreground"}`}
											>
												{KIND_LABEL[i.itemType]}
												{i.slides?.hidden ? " · hidden" : ""}
											</span>
										</span>
										<span
											className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
												count || c?.loop || c?.media
													? active
														? "bg-white/20"
														: "bg-muted"
													: i.itemType === "song" || i.itemType === "scripture"
														? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100"
														: active
															? "bg-white/20"
															: "bg-muted"
											}`}
										>
											{i.slides?.hidden
												? "—"
												: c?.loop
													? "Loop"
													: c?.media
														? c.media.kind === "video"
															? "Video"
															: "Picture"
														: count}
										</span>
									</Link>
								</li>
							);
						})}
					</ol>

					{selected ? (
						<section className="flex min-w-0 flex-col gap-4 rounded-3xl border bg-card p-5">
							<div>
								<p className="text-muted-foreground text-xs">
									{KIND_LABEL[selected.itemType]}
								</p>
								<h2 className="font-semibold text-xl">{selected.title}</h2>
							</div>

							{selected.itemType !== "song" && selected.itemType !== "media" ? (
								<div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#0197B2]/10 p-4">
									<NotebookPen
										className="size-6 shrink-0 text-hc-accent"
										aria-hidden="true"
									/>
									<p className="min-w-0 flex-1 text-sm">
										<span className="block font-semibold">Sermon notes</span>
										{cue?.hasNotes
											? `${cue.slides.length} ${cue.slides.length === 1 ? "step" : "steps"} — your notes on one side, the screen on the other.`
											: "Write what goes on screen and your own notes, step by step. Preach from your iPad."}
									</p>
									{edit ? (
										<Button
											asChild
											variant={cue?.hasNotes ? "outline" : "default"}
										>
											<Link
												href={`/services/${plan.id}/slides/${selected.id}/notes`}
											>
												{cue?.hasNotes ? "Edit notes" : "Write notes"}
											</Link>
										</Button>
									) : null}
									<Button asChild variant="outline">
										<a
											href={`/present/${plan.id}/preach`}
											target="_blank"
											rel="noopener"
										>
											<Tablet className="size-4" aria-hidden="true" />
											Preach from iPad
										</a>
									</Button>
								</div>
							) : null}

							{selected.itemType === "song" ? (
								<div className="flex flex-col gap-3 rounded-2xl bg-muted/50 p-4">
									{edit ? (
										<form
											action={linkItemSongFormAction}
											className="flex flex-wrap items-end gap-2"
										>
											<input
												type="hidden"
												name="planItemId"
												value={selected.id}
											/>
											<input type="hidden" name="back" value={itemHere} />
											<label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-sm">
												<span className="font-medium">
													Song from the library
												</span>
												<select
													name="songId"
													defaultValue={
														selected.refSong?.deletedAt
															? ""
															: (selected.refSong?.id ?? "")
													}
													className={selectClass}
												>
													<option value="">Not linked</option>
													{songs.map((s) => (
														<option key={s.id} value={s.id}>
															{s.title}
														</option>
													))}
												</select>
											</label>
											<Button type="submit" variant="outline">
												Link
											</Button>
										</form>
									) : null}
									<div className="flex flex-wrap gap-2">
										{selected.refSong && !selected.refSong.deletedAt ? (
											<Button asChild variant="outline">
												<Link
													href={`/services/songs/${selected.refSong.id}?back=${encodeURIComponent(itemHere)}`}
												>
													<ExternalLink className="size-4" aria-hidden="true" />
													{edit ? "Edit lyrics" : "See lyrics"}
												</Link>
											</Button>
										) : edit ? (
											<form action={createSongForItemFormAction}>
												<input
													type="hidden"
													name="planItemId"
													value={selected.id}
												/>
												<input type="hidden" name="back" value={itemHere} />
												<Button type="submit" variant="outline">
													New song called “{selected.title.slice(0, 40)}”
												</Button>
											</form>
										) : null}
									</div>
								</div>
							) : null}

							<form
								action={saveItemSlidesFormAction}
								className="flex flex-col gap-4"
							>
								<input type="hidden" name="planItemId" value={selected.id} />
								<input type="hidden" name="back" value={itemHere} />
								<fieldset className="flex flex-col gap-2 rounded-2xl bg-muted/50 p-4">
									<legend className="float-left mb-1 font-medium text-sm">
										What shows on screen
									</legend>
									{(
										[
											[
												"words",
												selected.itemType === "song"
													? "The lyrics"
													: selected.itemType === "scripture"
														? "The verses"
														: "Words (below)",
											],
											["media", "A picture or video from the media library"],
											["announcements", "The announcements loop"],
										] as const
									).map(([value, label]) => (
										<label
											key={value}
											className="flex min-h-11 items-center gap-3 text-sm"
										>
											<input
												type="radio"
												name="show"
												value={value}
												defaultChecked={value === showNow}
												disabled={!edit}
												className="size-5"
											/>
											{label}
										</label>
									))}
									<select
										name="mediaId"
										aria-label="Picture or video"
										defaultValue={selected.slides?.mediaId ?? ""}
										className={selectClass}
										disabled={!edit}
									>
										<option value="">Pick a picture or video…</option>
										{library.map((f) =>
											f.items.length ? (
												<optgroup key={f.id} label={f.name}>
													{f.items.map((m) => (
														<option key={m.id} value={m.id}>
															{m.name}
															{m.kind === "video" ? " · video" : ""}
														</option>
													))}
												</optgroup>
											) : null,
										)}
									</select>
									<p className="text-muted-foreground text-xs">
										Pictures, videos and the loop get ready in Present but only
										go on screen when you tap Show. Next skips them.
									</p>
								</fieldset>
								{selected.itemType === "song" ? (
									<Field
										label="Order for this week"
										htmlFor="slides-seq"
										hint={`Leave empty to use the song's usual order${selected.refSong?.sequence ? ` (${selected.refSong.sequence})` : ""}.`}
									>
										<Input
											id="slides-seq"
											name="sequence"
											maxLength={400}
											defaultValue={selected.slides?.sequence ?? ""}
											disabled={!edit}
										/>
									</Field>
								) : (
									<>
										{selected.itemType === "scripture" ? (
											<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
												<p className="text-sm">
													<span className="block font-medium">Passage</span>
													<span className="text-muted-foreground">
														{selected.refScripture ||
															"Add the reference on the Order tab (e.g. Psalm 23:1–3)."}
													</span>
												</p>
												<label className="flex flex-col gap-1 text-sm">
													<span className="font-medium">Translation</span>
													<select
														name="translation"
														defaultValue={selected.slides?.translation ?? "ESV"}
														className={selectClass}
														disabled={!edit}
													>
														{TRANSLATIONS.map((t) => (
															<option key={t} value={t}>
																{t}
															</option>
														))}
													</select>
												</label>
											</div>
										) : null}
										<Field
											label={
												selected.itemType === "scripture"
													? "Verses"
													: "Words on screen"
											}
											htmlFor="slides-body"
											hint={
												selected.itemType === "scripture"
													? "Paste the verses from your Bible app, or tap Get the ESV words. A blank line starts a new slide."
													: "Sermon points, an announcement, a welcome… A blank line starts a new slide. Leave empty to show just the backdrop."
											}
										>
											<textarea
												id="slides-body"
												name="body"
												rows={10}
												maxLength={20000}
												defaultValue={selected.slides?.body ?? ""}
												className={textareaClass}
												disabled={!edit}
											/>
										</Field>
										{edit &&
										selected.itemType === "scripture" &&
										selected.refScripture ? (
											<EsvFill
												reference={selected.refScripture}
												target="slides-body"
											/>
										) : null}
									</>
								)}
								<div className="grid gap-4 sm:grid-cols-2">
									<label className="flex flex-col gap-1 text-sm">
										<span className="font-medium">Backdrop for this item</span>
										<select
											name="backdropId"
											defaultValue={selected.slides?.backdropId ?? ""}
											className={selectClass}
											disabled={!edit}
										>
											<option value="">Same as the service</option>
											{backdrops.backdrops.map((b) => (
												<option key={b.id} value={b.id}>
													{b.name}
													{b.kind === "video" ? " · motion" : ""}
												</option>
											))}
										</select>
									</label>
									<Field
										label="Note for the band"
										htmlFor="slides-note"
										hint="Shown on the back-wall screen, e.g. “Soft, keys only”."
									>
										<Input
											id="slides-note"
											name="stageNote"
											maxLength={300}
											defaultValue={selected.slides?.stageNote ?? ""}
											disabled={!edit}
										/>
									</Field>
								</div>
								<label className="flex min-h-11 items-center gap-3 text-sm">
									<input
										type="checkbox"
										name="hidden"
										defaultChecked={selected.slides?.hidden ?? false}
										disabled={!edit}
										className="size-5"
									/>
									Leave this item out of Present
								</label>
								{edit ? (
									<div>
										<Button type="submit">Save slides</Button>
									</div>
								) : null}
							</form>

							<div className="flex flex-col gap-2">
								<h3 className="font-semibold">
									Preview{cue ? ` (${cue.slides.length})` : ""}
								</h3>
								{cue?.missingParts.length ? (
									<p className="rounded-xl bg-amber-50 p-3 text-amber-900 text-sm dark:bg-amber-950 dark:text-amber-100">
										No part called {cue.missingParts.join(", ")} in the lyrics.
									</p>
								) : null}
								{!cue ? (
									<p className="text-muted-foreground text-sm">
										Left out of Present.
									</p>
								) : cue.media ? (
									<div className="max-w-md">
										<BackdropPreview b={cue.media} play={false} />
										<p className="mt-1 text-muted-foreground text-sm">
											{cue.media.name} — goes up when you tap Show.
										</p>
									</div>
								) : cue.loop ? (
									<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
										Plays the{" "}
										<Link
											href="/services/media/announcements"
											className="font-medium underline"
										>
											announcements loop
										</Link>{" "}
										({deck.announcements.length}{" "}
										{deck.announcements.length === 1 ? "slide" : "slides"}) when
										you tap Show.
									</p>
								) : cue.slides.length === 0 ? (
									<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
										{cue.empty}
									</p>
								) : (
									<ol className="grid grid-cols-2 gap-2 md:grid-cols-3 2xl:grid-cols-4">
										{cue.slides.map((s, n) => (
											// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
											<li key={n}>
												<SlideThumb slide={s} backdrop={cue.backdrop} />
											</li>
										))}
									</ol>
								)}
							</div>
						</section>
					) : null}
				</div>
			)}
		</main>
	);
}
