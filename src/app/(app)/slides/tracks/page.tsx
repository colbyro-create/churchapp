// Present tracks link: MIDI cues from the multitracks computer (docs/07 § 133).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { TracksEditor } from "@/modules/present/components/tracks-editor";
import { getPresentShowSettings } from "@/modules/present/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tracks link" };

export default async function TracksPage() {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const { midi, macros } = await getPresentShowSettings(user);
	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				back={{ href: "/slides", label: "Presentation" }}
				title="Tracks link"
				description="Press play on the multitracks and the words follow. Your tracks computer (e.g. Playback) sends MIDI cues; Present moves the slides."
			/>
			<TracksEditor
				initial={midi}
				macros={macros}
				canEdit={can(user, "present.edit")}
			/>
		</main>
	);
}
