// Short path for a shared group event (docs/07 § 112): opens it inside its
// group. The group event page checks who may see it.
import { notFound, redirect } from "next/navigation";
import { groupOfEvent } from "@/modules/groups/event-queries";

export const dynamic = "force-dynamic";

export default async function GroupEventShortPath({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const groupId = await groupOfEvent(id);
	if (!groupId) notFound();
	redirect(`/my/groups/${groupId}/events/${id}`);
}
