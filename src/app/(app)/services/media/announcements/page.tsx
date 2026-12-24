// The announcements loop (docs/07 § 126): the announcement slides and videos
// running this month, in order, each until its last day. Put "Announcements
// loop" on a service's Slides tab, or tap Loop in Present, to play it.
import { ArrowDown, ArrowUp, Folder } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	addAnnouncementFormAction,
	moveAnnouncementFormAction,
	removeAnnouncementFormAction,
	setAnnouncementUntilFormAction,
	setAnnounceSecondsFormAction,
} from "@/modules/present/actions";
import { BackdropPreview } from "@/modules/present/components/backdrop-tile";
import { BACKDROPS_FOLDER } from "@/modules/present/library-rules";
import { getMediaLibrary } from "@/modules/present/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Announcements loop" };

const BACK = "/services/media/announcements";

export default async function AnnouncementsLoopPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const sp = await searchParams;
	const lib = await getMediaLibrary(user);
	const edit = can(user, "present.edit");
	const inLoop = new Set(lib.announcements.map((a) => a.mediaId));
	// Anything not already in the loop, announcements folder first.
	const addable = lib.rows
		.filter((r) => !inLoop.has(r.id) && r.folderId !== BACKDROPS_FOLDER)
		.sort(
			(a, b) =>
				Number(b.folderKind === "announcements") -
				Number(a.folderKind === "announcements"),
		);
	const running = lib.announcements.filter((a) => !a.ended).length;

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/services/media", label: "Media library" }}
				title="Announcements loop"
				description="Announcement slides that play one after another before service. Set it up once; it plays every week until you change it."
				actions={
					<Button asChild variant="outline">
						<Link href="/services/media?folder=folder-announcements">
							<Folder className="size-4" aria-hidden="true" />
							Announcements folder
						</Link>
					</Button>
				}
			/>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<section className="flex flex-wrap items-end justify-between gap-4 rounded-3xl border bg-card p-5">
				<div className="flex flex-col gap-1 text-sm">
					<h2 className="font-semibold text-lg">
						{running === 0
							? "Nothing in the loop yet"
							: `${running} ${running === 1 ? "slide" : "slides"} running`}
					</h2>
					<p className="text-muted-foreground">
						Pictures stay up for the seconds you pick; videos play to the end,
						then the next slide comes up. Pick a last day and a slide drops off
						by itself.
					</p>
				</div>
				{edit ? (
					<form
						action={setAnnounceSecondsFormAction}
						className="flex items-end gap-2"
					>
						<label
							htmlFor="loop-seconds"
							className="flex flex-col gap-1 text-sm"
						>
							<span className="font-medium">Seconds per picture</span>
							<Input
								id="loop-seconds"
								name="seconds"
								type="number"
								min={3}
								max={60}
								defaultValue={lib.announceSeconds}
								className="w-28"
							/>
						</label>
						<Button type="submit" variant="outline">
							Save
						</Button>
					</form>
				) : (
					<p className="text-sm">{lib.announceSeconds} seconds per picture</p>
				)}
			</section>

			{lib.announcements.length > 0 ? (
				<ol className="flex flex-col gap-3">
					{lib.announcements.map((a, i) => (
						<li
							key={a.id}
							className={`grid items-center gap-4 rounded-2xl border bg-card p-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto] ${a.ended ? "opacity-60" : ""}`}
						>
							<BackdropPreview b={a.media} play={false} />
							<div className="flex min-w-0 flex-col gap-2">
								<p className="font-semibold">
									{i + 1}. {a.media.name}
								</p>
								<p className="text-muted-foreground text-sm">
									{a.media.kind === "video" ? "Video" : "Picture"}
									{a.ended
										? " · Ended — not playing"
										: a.showUntil
											? ` · Until ${new Date(`${a.showUntil}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`
											: " · Until you take it out"}
								</p>
								{edit ? (
									<form
										action={setAnnouncementUntilFormAction}
										className="flex flex-wrap items-end gap-2"
									>
										<input type="hidden" name="id" value={a.id} />
										<label
											htmlFor={`until-${a.id}`}
											className="flex flex-col gap-1 text-sm"
										>
											<span>Last day</span>
											<Input
												id={`until-${a.id}`}
												type="date"
												name="showUntil"
												defaultValue={a.showUntil ?? ""}
												className="w-44"
											/>
										</label>
										<Button type="submit" variant="outline">
											Save
										</Button>
									</form>
								) : null}
							</div>
							{edit ? (
								<div className="flex gap-2 sm:flex-col">
									<form action={moveAnnouncementFormAction}>
										<input type="hidden" name="id" value={a.id} />
										<input type="hidden" name="by" value="up" />
										<Button
											type="submit"
											variant="outline"
											aria-label={`Move ${a.media.name} up`}
											disabled={i === 0}
										>
											<ArrowUp className="size-4" aria-hidden="true" />
										</Button>
									</form>
									<form action={moveAnnouncementFormAction}>
										<input type="hidden" name="id" value={a.id} />
										<input type="hidden" name="by" value="down" />
										<Button
											type="submit"
											variant="outline"
											aria-label={`Move ${a.media.name} down`}
											disabled={i === lib.announcements.length - 1}
										>
											<ArrowDown className="size-4" aria-hidden="true" />
										</Button>
									</form>
									<form action={removeAnnouncementFormAction}>
										<input type="hidden" name="id" value={a.id} />
										<Button type="submit" variant="ghost">
											Take out
										</Button>
									</form>
								</div>
							) : null}
						</li>
					))}
				</ol>
			) : null}

			{edit ? (
				<section className="flex flex-col gap-3">
					<h2 className="font-semibold text-lg">Add to the loop</h2>
					{addable.length === 0 ? (
						<p className="rounded-3xl border border-dashed p-6 text-center text-muted-foreground text-sm">
							Upload announcement slides to the{" "}
							<Link
								href="/services/media?folder=folder-announcements"
								className="font-medium underline"
							>
								Announcements folder
							</Link>{" "}
							first.
						</p>
					) : (
						<ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
							{addable.map((m) => (
								<li
									key={m.id}
									className="flex flex-col gap-2 rounded-2xl border bg-card p-2"
								>
									<BackdropPreview b={m} play={false} />
									<div className="flex items-center justify-between gap-2 px-1 pb-1">
										<span className="min-w-0 truncate font-medium text-sm">
											{m.name}
										</span>
										<form action={addAnnouncementFormAction}>
											<input type="hidden" name="back" value={BACK} />
											<input type="hidden" name="mediaId" value={m.id} />
											<Button type="submit" variant="outline">
												Add
											</Button>
										</form>
									</div>
								</li>
							))}
						</ul>
					)}
				</section>
			) : null}
		</main>
	);
}
