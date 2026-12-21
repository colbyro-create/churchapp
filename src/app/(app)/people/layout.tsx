// Big tabs across every People page (docs/07 § 75): Overview, People,
// Lists, Workflows, Forms, … and a "More" menu. Tabs follow permissions.

import { type SectionTab, SectionTabs } from "@/components/section-tabs";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

export default async function PeopleLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	const show = (t: SectionTab & { ok: boolean }) => t.ok;
	const strip = ({ ok: _ok, ...t }: SectionTab & { ok: boolean }) => t;
	const tabs = [
		{
			href: "/people/overview",
			label: "Overview",
			ok: can(user, "people.read"),
		},
		{
			href: "/people",
			label: "People",
			fallback: true,
			ok: can(user, "people.read"),
		},
		{ href: "/people/lists", label: "Lists", ok: can(user, "lists.read") },
		{
			href: "/people/workflows",
			label: "Workflows",
			ok: can(user, "workflow.work"),
		},
		{
			href: "/people/forms",
			label: "Forms",
			ok: can(user, "forms.manage") || can(user, "forms.submissions"),
		},
	]
		.filter(show)
		.map(strip);
	const more = [
		{ href: "/people/stats", label: "Stats", ok: can(user, "people.stats") },
		{ href: "/people/tags", label: "Tags", ok: can(user, "tags.read") },
		{
			href: "/people/email",
			label: "Email",
			ok: can(user, "email.send") || can(user, "email.greetings"),
		},
		{ href: "/people/fields", label: "Fields", ok: can(user, "fields.manage") },
		{
			href: "/people/family-requests",
			label: "Family requests",
			ok: can(user, "household.requests"),
		},
		{
			href: "/people/duplicates",
			label: "Duplicates",
			ok: can(user, "people.merge"),
		},
		{ href: "/people/import", label: "Import", ok: can(user, "people.import") },
		{ href: "/people/export", label: "Export", ok: can(user, "people.export") },
	]
		.filter(show)
		.map(strip);
	return (
		<div className="flex w-full flex-col gap-6">
			{tabs.length > 1 || more.length > 0 ? (
				<SectionTabs label="People" tabs={tabs} more={more} />
			) : null}
			{children}
		</div>
	);
}
