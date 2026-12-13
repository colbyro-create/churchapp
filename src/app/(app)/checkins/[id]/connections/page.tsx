// Check-in → Connections (docs/07 § 79): its calendar event (or the
// service type it follows) and registrations tied to it.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	CheckinConnections,
	ConnectionsIntro,
} from "@/modules/connections/components/panels";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connections · Check-ins" };

export default async function CheckinConnectionsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "attendance.view")) notFound();
	const { id } = await params;
	const panel = await CheckinConnections({ user, checkinEventId: id });
	if (!panel) notFound();
	return (
		<div className="flex flex-col gap-4">
			<ConnectionsIntro what="check-in" />
			{panel}
		</div>
	);
}
