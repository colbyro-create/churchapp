import { Users } from "lucide-react";
import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Groups" };

export default function MyGroupsPage() {
	return (
		<ComingSoon icon={Users} title="Groups">
			Find a small group, see when it meets, and stay in touch with your group —
			all right here.
		</ComingSoon>
	);
}
