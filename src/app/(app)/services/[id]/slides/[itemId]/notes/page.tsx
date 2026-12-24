// Sermon notes editor (docs/07 § 127).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { SermonEditor } from "@/modules/present/components/sermon-editor";
import { getSermonEditor } from "@/modules/present/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sermon notes" };

export default async function SermonNotesPage({
	params,
}: {
	params: Promise<{ id: string; itemId: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.edit")) notFound();
	const { id, itemId } = await params;
	const data = await getSermonEditor(user, id, itemId);
	if (!data) notFound();
	return (
		<main className="flex w-full max-w-5xl flex-col gap-5">
			<PageHeader
				back={{
					href: `/services/${id}/slides?item=${itemId}`,
					label: "Slides",
				}}
				title={`Sermon notes · ${data.title}`}
				description="Each step is one press of Next. What's on screen is for everyone; your notes are only for you."
			/>
			<SermonEditor
				planId={id}
				itemId={itemId}
				initial={data.sermon.steps}
				defaultRef={data.refScripture ?? ""}
			/>
		</main>
	);
}
