// One song (docs/07 § 125): edit its lyrics and see the slides they make.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	deleteSongFormAction,
	updateSongFormAction,
} from "@/modules/present/actions";
import { SlideThumb } from "@/modules/present/components/slide-thumb";
import { SongForm } from "@/modules/present/components/song-form";
import { getSong } from "@/modules/present/queries";
import { songSlides } from "@/modules/present/slides";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Song" };

export default async function SongPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string; back?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const { id } = await params;
	const sp = await searchParams;
	const song = await getSong(user, id);
	if (!song) notFound();
	const edit = can(user, "present.edit");
	const preview = songSlides(song.lyrics, song.sequence);
	// Came from a plan's Slides tab: go back there.
	const back =
		sp.back && /^\/services\/[\w-]+\/slides(\?item=[\w-]+)?$/.test(sp.back)
			? sp.back
			: undefined;
	const here = `/services/songs/${song.id}${back ? `?back=${encodeURIComponent(back)}` : ""}`;
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={
					back
						? { href: back, label: "Slides" }
						: { href: "/services/songs", label: "Songs" }
				}
				title={song.title}
				description={
					[song.author, song.defaultKey ? `Key ${song.defaultKey}` : null]
						.filter(Boolean)
						.join(" · ") || undefined
				}
			/>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />
			<div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				<section className="rounded-3xl border bg-card p-5">
					{edit ? (
						<SongForm
							action={updateSongFormAction}
							song={song}
							submit="Save song"
							back={here}
						/>
					) : (
						<pre className="whitespace-pre-wrap font-sans text-sm">
							{song.lyrics || "No lyrics yet."}
						</pre>
					)}
				</section>
				<section className="flex flex-col gap-3">
					<h2 className="font-semibold text-lg">
						Slides ({preview.slides.length})
					</h2>
					{preview.missing.length ? (
						<p className="rounded-xl bg-amber-50 p-3 text-amber-900 text-sm dark:bg-amber-950 dark:text-amber-100">
							The order names {preview.missing.join(", ")}, but the lyrics have
							no part with that name. Parts found:{" "}
							{preview.parts.join(", ") || "none"}.
						</p>
					) : null}
					{preview.slides.length === 0 ? (
						<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
							Paste lyrics to see the slides.
						</p>
					) : (
						<ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
							{preview.slides.map((s, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
								<li key={i}>
									<SlideThumb slide={s} />
								</li>
							))}
						</ol>
					)}
					{edit ? (
						<form action={deleteSongFormAction} className="mt-4">
							<input type="hidden" name="id" value={song.id} />
							<Button type="submit" variant="outline">
								Remove song
							</Button>
						</form>
					) : null}
				</section>
			</div>
		</main>
	);
}
