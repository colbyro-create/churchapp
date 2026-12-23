import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { createSongFormAction } from "@/modules/present/actions";
import { SongForm } from "@/modules/present/components/song-form";
import { Msg } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Add song" };

export default async function NewSongPage({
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
				title="Add song"
			/>
			<Msg msg={msg} />
			<SongForm action={createSongFormAction} submit="Add song" />
		</main>
	);
}
