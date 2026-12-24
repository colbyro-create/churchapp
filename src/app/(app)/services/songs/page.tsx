// Song library for Heart City Present (docs/07 § 125).
import { ImageIcon, Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listSongs } from "@/modules/present/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Songs" };

export default async function SongsPage({
	searchParams,
}: {
	searchParams: Promise<{ q?: string; msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const sp = await searchParams;
	const rows = await listSongs(user, sp.q);
	const edit = can(user, "present.edit");
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/services", label: "Services" }}
				title="Songs"
				description="Lyrics live here once. Every service that uses a song gets its slides from it."
				actions={
					<>
						<Button asChild variant="outline">
							<Link href="/services/media">
								<ImageIcon className="size-4" aria-hidden="true" />
								Media library
							</Link>
						</Button>
						{edit ? (
							<Button asChild variant="outline">
								<Link href="/services/songs/report">CCLI report</Link>
							</Button>
						) : null}
						{edit ? (
							<Button asChild variant="outline">
								<Link href="/services/songs/import">Paste from SongSelect</Link>
							</Button>
						) : null}
						{edit ? (
							<Button asChild>
								<Link href="/services/songs/new">
									<Plus className="size-4" aria-hidden="true" />
									Add song
								</Link>
							</Button>
						) : null}
					</>
				}
			/>
			<Msg msg={sp.msg} />
			<Done msg={sp.done} />
			<form className="flex max-w-xl gap-2">
				<label htmlFor="song-q" className="sr-only">
					Search songs
				</label>
				<Input
					id="song-q"
					name="q"
					defaultValue={sp.q ?? ""}
					placeholder="Search by title, writer or CCLI number"
				/>
				<Button type="submit" variant="outline">
					<Search className="size-4" aria-hidden="true" />
					Search
				</Button>
			</form>
			{rows.length === 0 ? (
				<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground text-sm">
					{sp.q
						? "No songs match that."
						: "No songs yet. Add your first one and paste in its lyrics."}
				</p>
			) : (
				<div className="overflow-x-auto rounded-2xl border bg-card">
					<table className="w-full text-left text-sm">
						<thead className="border-b text-muted-foreground">
							<tr>
								<th className="px-4 py-3 font-medium">Title</th>
								<th className="px-4 py-3 font-medium">Key</th>
								<th className="hidden px-4 py-3 font-medium sm:table-cell">
									CCLI
								</th>
								<th className="px-4 py-3 font-medium">Lyrics</th>
								<th className="hidden px-4 py-3 font-medium sm:table-cell">
									Used
								</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((r) => (
								<tr key={r.id} className="border-b last:border-0">
									<td className="px-4 py-3">
										<Link
											href={`/services/songs/${r.id}`}
											className="font-semibold hover:underline"
										>
											{r.title}
										</Link>
										{r.author ? (
											<span className="block text-muted-foreground text-xs">
												{r.author}
											</span>
										) : null}
									</td>
									<td className="px-4 py-3">{r.defaultKey ?? "—"}</td>
									<td className="hidden px-4 py-3 sm:table-cell">
										{r.ccliNumber ?? "—"}
									</td>
									<td className="px-4 py-3">
										{r.parts ? (
											`${r.parts} ${r.parts === 1 ? "part" : "parts"}`
										) : (
											<span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 text-xs dark:bg-amber-950 dark:text-amber-100">
												Needs lyrics
											</span>
										)}
									</td>
									<td className="hidden px-4 py-3 sm:table-cell">{r.uses}×</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</main>
	);
}
