// Heart City Present media library (docs/07 § 126): folders of pictures and
// videos used every week — announcement graphics, other graphics, videos,
// backdrops and your own folders. The Present app shows the same folders down
// its left side.
import { Folder, Megaphone, Music, Plus } from "lucide-react";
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
	archiveBackdropFormAction,
	createFolderFormAction,
	deleteFolderFormAction,
	moveMediaFormAction,
	renameBackdropFormAction,
	renameFolderFormAction,
	setDefaultBackdropFormAction,
} from "@/modules/present/actions";
import { BackdropPreview } from "@/modules/present/components/backdrop-tile";
import { BackdropUpload } from "@/modules/present/components/backdrop-upload";
import { BACKDROPS_FOLDER } from "@/modules/present/library-rules";
import { getMediaLibrary } from "@/modules/present/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Media library" };

const mb = (n: number) =>
	`${(n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1)} MB`;

const HELP: Record<string, string> = {
	announcements:
		"Announcement slides and videos. Add them to the announcements loop to play before service.",
	graphics:
		"Sermon graphics, series art, giving and welcome slides — anything you put on screen by itself.",
	videos:
		"Videos you play with sound, like the weekly announcements video or a baptism story.",
	backdrops:
		"Pictures and silent looping motion videos shown behind lyrics, scripture and points.",
	custom: "Your own folder.",
};

const selectClass =
	"h-11 rounded-md border border-input bg-transparent px-2 text-base";

export default async function MediaLibraryPage({
	searchParams,
}: {
	searchParams: Promise<{ folder?: string; msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const sp = await searchParams;
	const lib = await getMediaLibrary(user);
	const edit = can(user, "present.edit");
	const folder = lib.folders.find((f) => f.id === sp.folder) ?? lib.folders[0];
	const here = `/slides/media?folder=${folder.id}`;
	const rows = lib.rows.filter((r) => r.folderId === folder.id);
	const inLoop = new Set(lib.announcements.map((a) => a.mediaId));
	const isBackdrops = folder.id === BACKDROPS_FOLDER;

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/slides", label: "Presentation" }}
				title="Media library"
				description="Pictures and videos you use week after week. They show up in Heart City Present's left panel, ready to go on screen."
				actions={
					<>
						<Button asChild variant="outline">
							<Link href="/slides/media/announcements">
								<Megaphone className="size-4" aria-hidden="true" />
								Announcements loop
							</Link>
						</Button>
						<Button asChild variant="outline">
							<Link href="/slides/songs">
								<Music className="size-4" aria-hidden="true" />
								Songs
							</Link>
						</Button>
						<Button asChild variant="outline">
							<Link href="/slides/looks">Slide looks</Link>
						</Button>
					</>
				}
			/>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
				<nav aria-label="Folders" className="flex flex-col gap-3">
					<ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
						{lib.folders.map((f) => {
							const on = f.id === folder.id;
							return (
								<li key={f.id} className="shrink-0">
									<Link
										href={`/slides/media?folder=${f.id}`}
										aria-current={on ? "page" : undefined}
										className={`flex min-h-11 items-center gap-2 rounded-full px-4 font-medium text-sm lg:rounded-xl ${
											on
												? "bg-[#016E82] text-white"
												: "border bg-card hover:bg-muted"
										}`}
									>
										<Folder className="size-4 shrink-0" aria-hidden="true" />
										<span className="truncate">{f.name}</span>
										<span
											className={`ml-auto pl-2 text-xs ${on ? "text-white/80" : "text-muted-foreground"}`}
										>
											{f.count}
										</span>
									</Link>
								</li>
							);
						})}
					</ul>
					{edit ? (
						<form action={createFolderFormAction} className="flex gap-2">
							<label htmlFor="new-folder" className="sr-only">
								New folder name
							</label>
							<Input
								id="new-folder"
								name="name"
								placeholder="New folder"
								maxLength={40}
								required
							/>
							<Button type="submit" variant="outline" aria-label="Add folder">
								<Plus className="size-4" aria-hidden="true" />
							</Button>
						</form>
					) : null}
				</nav>

				<section className="flex min-w-0 flex-col gap-4">
					<div className="flex flex-col gap-4 rounded-3xl border bg-card p-5 md:flex-row md:items-start md:justify-between">
						<div className="flex min-w-0 flex-col gap-1">
							<h2 className="font-semibold text-xl">{folder.name}</h2>
							<p className="text-muted-foreground text-sm">
								{HELP[folder.kind]}
							</p>
							<p className="text-muted-foreground text-sm">
								Pictures (JPG, PNG, WebP) or videos (MP4, MOV, WebM), up to{" "}
								{lib.maxMb} MB each. Best size 1920 × 1080. Bigger videos? Put
								them in a folder on the Sunday computer and open the{" "}
								<strong>This computer</strong> tab in Present — nothing to
								upload.
							</p>
						</div>
						{edit ? (
							<div className="flex shrink-0 flex-col gap-2 md:w-72">
								{lib.storageReady ? (
									<BackdropUpload
										folderId={folder.id}
										label={`Upload to ${folder.name}`}
									/>
								) : (
									<p className="rounded-xl bg-amber-50 p-3 text-amber-900 text-sm dark:bg-amber-950 dark:text-amber-100">
										File storage isn't set up yet, so uploads are off.
									</p>
								)}
							</div>
						) : null}
					</div>

					{edit && isBackdrops ? (
						<form
							action={setDefaultBackdropFormAction}
							className="flex flex-wrap items-end gap-2 rounded-3xl border bg-card p-5"
						>
							<input type="hidden" name="back" value={here} />
							<label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
								<span className="font-medium">Church default backdrop</span>
								<span className="text-muted-foreground">
									Shown behind every service unless you pick another.
								</span>
								<select
									name="backdropId"
									defaultValue={lib.defaultBackdropId ?? ""}
									className={selectClass}
								>
									<option value="">Plain dark background</option>
									{rows.map((r) => (
										<option key={r.id} value={r.id}>
											{r.name}
										</option>
									))}
								</select>
							</label>
							<Button type="submit" variant="outline">
								Save
							</Button>
						</form>
					) : null}

					{edit && folder.kind === "custom" ? (
						<div className="flex flex-wrap items-end gap-2">
							<form
								action={renameFolderFormAction}
								className="flex min-w-0 flex-1 gap-2"
							>
								<input type="hidden" name="back" value={here} />
								<input type="hidden" name="id" value={folder.id} />
								<label htmlFor="folder-name" className="sr-only">
									Folder name
								</label>
								<Input
									id="folder-name"
									name="name"
									defaultValue={folder.name}
									maxLength={40}
								/>
								<Button type="submit" variant="outline">
									Rename
								</Button>
							</form>
							{rows.length === 0 ? (
								<form action={deleteFolderFormAction}>
									<input type="hidden" name="id" value={folder.id} />
									<Button type="submit" variant="ghost">
										Remove folder
									</Button>
								</form>
							) : null}
						</div>
					) : null}

					{rows.length === 0 ? (
						<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground text-sm">
							Nothing in {folder.name} yet.
						</p>
					) : (
						<ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
							{rows.map((b) => (
								<li
									key={b.id}
									className="flex flex-col gap-2 rounded-2xl border bg-card p-2"
								>
									<BackdropPreview b={b} play={isBackdrops} />
									<div className="flex flex-col gap-2 px-1 pb-1">
										{edit ? (
											<form
												action={renameBackdropFormAction}
												className="flex gap-2"
											>
												<input type="hidden" name="back" value={here} />
												<input type="hidden" name="id" value={b.id} />
												<label htmlFor={`m-${b.id}`} className="sr-only">
													Name
												</label>
												<Input
													id={`m-${b.id}`}
													name="name"
													defaultValue={b.name}
													maxLength={80}
												/>
												<Button type="submit" variant="outline">
													Save
												</Button>
											</form>
										) : (
											<p className="font-semibold">{b.name}</p>
										)}
										<p className="text-muted-foreground text-xs">
											{b.kind === "video" ? "Video" : "Picture"} ·{" "}
											{mb(b.sizeBytes)}
											{b.id === lib.defaultBackdropId
												? " · Church default"
												: ""}
											{inLoop.has(b.id) ? " · In the announcements loop" : ""}
										</p>
										{edit ? (
											<div className="flex flex-wrap items-center gap-2">
												<form
													action={moveMediaFormAction}
													className="flex w-full min-w-0 gap-2"
												>
													<input type="hidden" name="back" value={here} />
													<input type="hidden" name="id" value={b.id} />
													<label htmlFor={`mv-${b.id}`} className="sr-only">
														Move to folder
													</label>
													<select
														id={`mv-${b.id}`}
														name="folderId"
														defaultValue={folder.id}
														className={`${selectClass} min-w-0 flex-1`}
													>
														{lib.folders.map((f) => (
															<option key={f.id} value={f.id}>
																{f.name}
															</option>
														))}
													</select>
													<Button type="submit" variant="outline">
														Move
													</Button>
												</form>
												{!inLoop.has(b.id) && !isBackdrops ? (
													<form action={addAnnouncementFormAction}>
														<input type="hidden" name="back" value={here} />
														<input type="hidden" name="mediaId" value={b.id} />
														<Button type="submit" variant="outline">
															Add to loop
														</Button>
													</form>
												) : null}
												<form action={archiveBackdropFormAction}>
													<input type="hidden" name="back" value={here} />
													<input type="hidden" name="id" value={b.id} />
													<Button type="submit" variant="ghost">
														Remove
													</Button>
												</form>
											</div>
										) : null}
									</div>
								</li>
							))}
						</ul>
					)}
				</section>
			</div>
		</main>
	);
}
