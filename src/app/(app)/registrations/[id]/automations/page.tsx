// Automations moved into Set up → Messages (docs/07 § 97).

import { redirect } from "next/navigation";

export default async function OldAutomations({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	redirect(`/registrations/${id}/configuration/automations`);
}
