// Leader app — one week's kids lesson (docs/07 § 139): the words parents
// read, then files and links, then Ready / delete.
import {
	ArrowDown,
	ArrowUp,
	Eye,
	FileText,
	Link2,
	PlayCircle,
	Trash2,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { isStorageConfigured } from "@/lib/storage/s3";
import { formatBytes } from "@/modules/groups/resources-rules";
import {
	addKidsLinkFormAction,
	deleteKidsWeekFormAction,
	moveKidsItemFormAction,
	removeKidsItemFormAction,
	updateKidsWeekFormAction,
} from "@/modules/kids/actions";
import { KidsFileUpload } from "@/modules/kids/components/file-upload";
import { KidsStatusPill } from "@/modules/kids/components/status-pill";
import { getKidsWeek } from "@/modules/kids/queries";
import { fileKind, weekRangeLabel, youTubeId } from "@/modules/kids/rules";

export const metadata: Metadata = { title: "Kids lesson" };
export const dynamic = "force-dynamic";

const area =
	"w-full rounded-xl border border-input bg-background p-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring";
const card = "flex flex-col gap-4 rounded-3xl border border-border bg-card p-5";

export default async function KidsWeekPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "kids.manage")) notFound();
	const [{ id }, { msg, done }] = await Promise.all([params, searchParams]);
	const w = await getKidsWeek(user, id);
	if (!w) notFound();
	const storage = isStorageConfigured();
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/kids", label: "Kids lessons" }}
				title={w.title}
				description={`Week of ${weekRangeLabel(w.weekOf)}`}
				meta={<KidsStatusPill status={w.status} />}
				actions={
					<Link href={`/my/kids/${w.id}`} className={pillLink}>
						<Eye aria-hidden="true" />
						See it as a parent
					</Link>
				}
			/>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			{done ? (
				<p role="status" className="rounded-xl bg-hc-teal/15 p-3 text-sm">
					{done}
				</p>
			) : null}
			<div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				<form
					action={updateKidsWeekFormAction}
					className={`${card} self-start`}
				>
					<input type="hidden" name="id" value={w.id} />
					<h2 className="font-bold font-heading text-xl">The lesson</h2>
					<div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
						<label htmlFor="kids-weekOf" className="flex flex-col gap-1.5">
							<span className="font-semibold">Week of (Sunday)</span>
							<Input
								id="kids-weekOf"
								type="date"
								name="weekOf"
								required
								defaultValue={w.weekOf}
							/>
						</label>
						<label htmlFor="kids-title" className="flex flex-col gap-1.5">
							<span className="font-semibold">Lesson title</span>
							<Input
								id="kids-title"
								name="title"
								required
								maxLength={120}
								defaultValue={w.title}
							/>
						</label>
					</div>
					<label htmlFor="kids-bigIdea" className="flex flex-col gap-1.5">
						<span className="font-semibold">Big idea</span>
						<span className="text-muted-foreground text-sm">
							The one thing kids should remember this week.
						</span>
						<Input
							id="kids-bigIdea"
							name="bigIdea"
							maxLength={300}
							defaultValue={w.bigIdea ?? ""}
							placeholder="e.g. God can do a lot with a little."
						/>
					</label>
					<div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
						<label className="flex flex-col gap-1.5">
							<span className="font-semibold">Memory verse</span>
							<textarea
								name="memoryVerse"
								rows={3}
								maxLength={600}
								defaultValue={w.memoryVerse ?? ""}
								className={area}
							/>
						</label>
						<label htmlFor="kids-verseRef" className="flex flex-col gap-1.5">
							<span className="font-semibold">Verse</span>
							<Input
								id="kids-verseRef"
								name="verseRef"
								maxLength={80}
								defaultValue={w.verseRef ?? ""}
								placeholder="e.g. John 6:11"
							/>
						</label>
					</div>
					<label className="flex flex-col gap-1.5">
						<span className="font-semibold">For parents this week</span>
						<span className="text-muted-foreground text-sm">
							What we learned, questions to ask at dinner, a family activity or
							prayer. Leave a blank line between paragraphs.
						</span>
						<textarea
							name="body"
							rows={10}
							maxLength={10000}
							defaultValue={w.body}
							className={area}
						/>
					</label>
					<label className="flex items-start gap-3 rounded-2xl border border-border p-4">
						<input
							type="checkbox"
							name="ready"
							defaultChecked={w.ready}
							className="mt-1 size-5 accent-hc-teal"
						/>
						<span>
							<span className="block font-semibold">Ready for parents</span>
							<span className="block text-muted-foreground text-sm">
								Shows in the members app under Kids from its Sunday. Leave it
								off while you&rsquo;re still working on it.
							</span>
						</span>
					</label>
					<div>
						<Button type="submit">Save</Button>
					</div>
				</form>

				<div className="flex flex-col gap-5">
					<section id="items" className={card}>
						<h2 className="font-bold font-heading text-xl">
							Files &amp; videos
						</h2>
						{w.items.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								Nothing yet. Add your curriculum&rsquo;s parent page, an
								activity sheet, or the week&rsquo;s video below.
							</p>
						) : (
							<ul className="flex flex-col divide-y divide-border">
								{w.items.map((item, i) => {
									const yt =
										item.kind === "link" && item.url
											? youTubeId(item.url)
											: null;
									const Icon =
										item.kind === "link"
											? yt
												? PlayCircle
												: Link2
											: fileKind(item.fileType) === "video"
												? PlayCircle
												: FileText;
									return (
										<li key={item.id} className="flex items-center gap-3 py-3">
											<Icon
												className="size-5 shrink-0 text-hc-accent"
												aria-hidden="true"
											/>
											<span className="min-w-0 flex-1">
												<span className="block truncate font-semibold">
													{item.title}
												</span>
												<span className="block truncate text-muted-foreground text-xs">
													{item.kind === "link"
														? yt
															? "YouTube video"
															: item.url
														: [
																item.fileName,
																item.fileSize
																	? formatBytes(item.fileSize)
																	: null,
															]
																.filter(Boolean)
																.join(" · ")}
												</span>
											</span>
											<form action={moveKidsItemFormAction}>
												<input type="hidden" name="itemId" value={item.id} />
												<input type="hidden" name="dir" value="up" />
												<Button
													type="submit"
													variant="outline"
													size="icon"
													disabled={i === 0}
													aria-label={`Move ${item.title} up`}
												>
													<ArrowUp aria-hidden="true" />
												</Button>
											</form>
											<form action={moveKidsItemFormAction}>
												<input type="hidden" name="itemId" value={item.id} />
												<input type="hidden" name="dir" value="down" />
												<Button
													type="submit"
													variant="outline"
													size="icon"
													disabled={i === w.items.length - 1}
													aria-label={`Move ${item.title} down`}
												>
													<ArrowDown aria-hidden="true" />
												</Button>
											</form>
											<form action={removeKidsItemFormAction}>
												<input type="hidden" name="itemId" value={item.id} />
												<Button
													type="submit"
													variant="outline"
													size="icon"
													aria-label={`Remove ${item.title}`}
												>
													<Trash2 aria-hidden="true" />
												</Button>
											</form>
										</li>
									);
								})}
							</ul>
						)}
					</section>

					<section id="add" className={card}>
						<h2 className="font-bold font-heading text-xl">Add a file</h2>
						{storage ? (
							<KidsFileUpload weekId={w.id} />
						) : (
							<p className="text-muted-foreground text-sm">
								File storage isn&rsquo;t set up yet, so only links can be added
								for now.
							</p>
						)}
					</section>

					<section className={card}>
						<h2 className="font-bold font-heading text-xl">
							Add a link or YouTube video
						</h2>
						<form
							action={addKidsLinkFormAction}
							className="flex flex-col gap-3"
						>
							<input type="hidden" name="weekId" value={w.id} />
							<label htmlFor="kids-link-url" className="flex flex-col gap-1.5">
								<span className="font-semibold">Link</span>
								<Input
									id="kids-link-url"
									name="url"
									type="url"
									required
									placeholder="https://"
								/>
								<span className="text-muted-foreground text-xs">
									YouTube videos play right in the app.
								</span>
							</label>
							<label
								htmlFor="kids-link-title"
								className="flex flex-col gap-1.5"
							>
								<span className="font-semibold">Name</span>
								<Input
									id="kids-link-title"
									name="title"
									required
									maxLength={120}
									placeholder="e.g. This week's Bible story video"
								/>
							</label>
							<label
								htmlFor="kids-link-description"
								className="flex flex-col gap-1.5"
							>
								<span className="font-semibold">
									A line for parents (optional)
								</span>
								<Input
									id="kids-link-description"
									name="description"
									maxLength={300}
								/>
							</label>
							<div>
								<Button type="submit">Add link</Button>
							</div>
						</form>
					</section>

					<details className="rounded-3xl border border-border bg-card p-5">
						<summary className="cursor-pointer font-semibold">
							Delete this week
						</summary>
						<form
							action={deleteKidsWeekFormAction}
							className="mt-3 flex flex-col gap-3"
						>
							<input type="hidden" name="id" value={w.id} />
							<p className="text-muted-foreground text-sm">
								Parents won&rsquo;t see it any more, and its files are removed.
							</p>
							<div>
								<Button type="submit" variant="destructive">
									<Trash2 aria-hidden="true" />
									Delete week
								</Button>
							</div>
						</form>
					</details>
				</div>
			</div>
		</main>
	);
}
