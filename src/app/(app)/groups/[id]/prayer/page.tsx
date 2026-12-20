// Group → Prayer (leader app, docs/07 § 115).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { getGroupPrayer } from "@/modules/groups/chat-queries";
import { GroupPrayerView } from "@/modules/groups/components/group-prayer-view";
import { loadLeaderGroup } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group prayer" };
export const dynamic = "force-dynamic";

export default async function GroupPrayerPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const prayer = await getGroupPrayer(user, id);
	if (!prayer) {
		return (
			<p className="rounded-3xl border border-border bg-card p-5 text-sm">
				Only people in this group and church staff can read its prayer requests.
			</p>
		);
	}
	const { timezone } = await getChurchPlace();
	return <GroupPrayerView prayer={prayer} timezone={timezone} />;
}
