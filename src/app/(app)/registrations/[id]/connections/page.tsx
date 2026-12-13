// Registration → Connections (docs/07 § 79): its calendar event, check-in
// and (through the event) service plan.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	ConnectionsIntro,
	RegistrationConnections,
} from "@/modules/connections/components/panels";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connections · Registration" };

export default async function RegistrationConnectionsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.view")) notFound();
	const { id } = await params;
	const panel = await RegistrationConnections({ user, registrationId: id });
	if (!panel) notFound();
	return (
		<div className="flex flex-col gap-4">
			<h2 className="font-bold font-heading text-xl">Connections</h2>
			<ConnectionsIntro what="registration" />
			{panel}
		</div>
	);
}
