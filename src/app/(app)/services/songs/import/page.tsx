// Paste a song from SongSelect (docs/07 § 127).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { importSongFormAction } from "@/modules/present/live-actions";
import { Msg } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Paste a song" };

export default async function ImportSongPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.edit")) notFound();
	const { msg } = await searchParams;
	return (
		<main className="flex w-full max-w-4xl flex-col gap-5">
			<PageHeader
				back={{ href: "/services/songs", label: "Songs" }}
				title="Paste a song from SongSelect"
				description="We pick out the title, the parts (Verse 1, Chorus…), the writers and the CCLI song number."
			/>
			<Msg msg={msg} />
			<ol className="flex list-decimal flex-col gap-1 rounded-2xl bg-muted/60 p-4 pl-9 text-sm">
				<li>In SongSelect, open the song and choose Lyrics.</li>
				<li>Tap Copy (or select all the words and copy them).</li>
				<li>Paste everything below — the copyright lines at the bottom too.</li>
			</ol>
			<form action={importSongFormAction} className="flex flex-col gap-3">
				<label htmlFor="song-text" className="font-semibold">
					The song
				</label>
				<textarea
					id="song-text"
					name="text"
					required
					rows={18}
					className="w-full rounded-xl border bg-background p-3 font-mono text-sm"
					placeholder={
						"Song title\n\nVerse 1\nFirst line…\n\nChorus\n…\n\nCCLI Song # 0000000\nWriter names\n© …"
					}
				/>
				<div>
					<Button type="submit">Add to the song library</Button>
				</div>
			</form>
		</main>
	);
}
