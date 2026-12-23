// Heart City Present (docs/07 § 125): the church's own presentation app.
// Full screen, dark, no leader-app menus. Opened at /present (later
// present.heartcitychurch.net). Admin, staff and anyone given Present
// Viewer or Editor access.
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
	title: { default: "Heart City Present", template: "%s · Heart City Present" },
	robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0b0f12" };

export default async function PresentLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	return (
		<div className="dark min-h-dvh bg-[#0b0f12] text-white">{children}</div>
	);
}
