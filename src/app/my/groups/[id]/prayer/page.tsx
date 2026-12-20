// Congregation app — a group's prayer requests (docs/07 § 115).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { getGroupPrayer } from "@/modules/groups/chat-queries";
import { GroupPrayerView } from "@/modules/groups/components/group-prayer-view";

export const metadata: Metadata = { title: "Prayer requests" };
export const dynamic = "force-dynamic";

export default async function MyGroupPrayerPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const prayer = await getGroupPrayer(user, id);
	if (!prayer || prayer.churchWide) notFound();
	const { timezone } = await getChurchPlace();
	return (
		<main className="flex flex-col gap-4">
			<BackLink href={`/my/groups/${id}`}>{prayer.groupName}</BackLink>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Prayer requests
			</h1>
			<GroupPrayerView
				prayer={prayer}
				timezone={timezone}
				warm
				privateHref="/my/prayer"
			/>
		</main>
	);
}
