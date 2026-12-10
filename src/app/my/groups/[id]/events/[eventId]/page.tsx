import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { EventDetailView } from "@/modules/groups/components/event-views";
import { getGroupEvent } from "@/modules/groups/event-queries";

export const metadata: Metadata = { title: "Group event" };
export const dynamic = "force-dynamic";

export default async function MyGroupEventPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string; eventId: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const { id, eventId } = await params;
	const { msg } = await searchParams;
	const user = await getCurrentUser();
	const e = await getGroupEvent(user, eventId);
	if (!e || e.groupId !== id) notFound();
	return (
		<main>
			<EventDetailView e={e} app="my" now={new Date()} msg={msg} />
		</main>
	);
}
