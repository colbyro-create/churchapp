// Leader app — News & pages (docs/07 § 110, § 115): tabs Pages · Messages ·
// Page views.
import { notFound } from "next/navigation";
import { type SectionTab, SectionTabs } from "@/components/section-tabs";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

export default async function AnnouncementsLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	const pages = can(user, "pages.manage");
	const views = can(user, "views.read");
	const messages = can(user, "messages.send");
	if (!pages && !views && !messages) notFound();
	const tabs: SectionTab[] = [
		...(pages
			? [{ href: "/announcements", label: "Pages", fallback: true }]
			: []),
		...(messages
			? [{ href: "/announcements/messages", label: "Messages" }]
			: []),
		...(views ? [{ href: "/announcements/views", label: "Page views" }] : []),
	];
	return (
		<div className="flex w-full flex-col gap-6">
			{tabs.length > 1 ? <SectionTabs label="News" tabs={tabs} /> : null}
			{children}
		</div>
	);
}
