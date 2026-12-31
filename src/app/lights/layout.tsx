// HC Lights (docs/07 § 163): the church's own lighting program. Full screen,
// dark, no leader-app menus. Opened at /lights (later its own app). Same
// access as Production: present.view runs the lights, present.edit sets up.
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
	title: { default: "HC Lights", template: "%s · HC Lights" },
	robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#071c22" };

export default async function LightsLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	return (
		<div className="dark min-h-dvh bg-[#071c22] text-white">{children}</div>
	);
}
