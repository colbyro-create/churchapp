// Configuration tab (docs/07 § 56): left menu like Planning Center's —
// About, Settings, Selection types, questions, confirmation message. Money
// and extras (add-ons, discounts, scholarships, forms, reminders,
// check-ins) are marked "Soon" until they're built.

import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	type GroupTab,
	GroupTabs,
} from "@/modules/groups/components/group-tabs";

export default async function ConfigurationLayout({
	params,
	children,
}: {
	params: Promise<{ id: string }>;
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.manage")) notFound();
	const { id } = await params;
	const b = `/registrations/${id}/configuration`;
	const tabs: GroupTab[] = [
		{ href: b, label: "About" },
		{ href: `${b}/settings`, label: "Settings" },
		{ href: `${b}/selections`, label: "Selection types" },
		{ href: `${b}/add-ons`, label: "Add-on options", soon: true },
		{ href: `${b}/attendee-questions`, label: "Attendee questions" },
		{ href: `${b}/registration-questions`, label: "Registration questions" },
		{ href: `${b}/discounts`, label: "Discounts", soon: true },
		{ href: `${b}/scholarships`, label: "Scholarships", soon: true },
		{ href: `${b}/confirmation`, label: "Confirmation message" },
		{ href: `${b}/forms`, label: "Forms", soon: true },
		{ href: `${b}/reminders`, label: "Reminders", soon: true },
		{ href: `${b}/check-ins`, label: "Check-ins", soon: true },
	];
	return (
		<div className="flex flex-col gap-5 md:flex-row md:items-start">
			<GroupTabs tabs={tabs} label="Configuration" />
			<div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
		</div>
	);
}
