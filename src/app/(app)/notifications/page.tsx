import { Bell } from "lucide-react";
import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
	return (
		<ComingSoon icon={Bell} title="You're all caught up">
			Schedule requests, event approvals and registration updates will appear
			here.
		</ComingSoon>
	);
}
