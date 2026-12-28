// Congregation app shell (docs/07 § 33, § 35, § 49): warm and light, or
// near-black when the phone is in dark mode (.hc-warm follows the phone);
// header + tabs Home, Groups, Serving, Giving. Installs as its own
// home-screen app ("Heart City", teal icon). On iPad and computer screens
// (§ 84) the page widens and globals.css scales the whole app up a size.

import type { Metadata, Viewport } from "next";
import { CongregationHeader } from "@/components/shell/congregation-header";
import { CongregationNav } from "@/components/shell/congregation-nav";
import { NavProgress } from "@/components/shell/nav-progress";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isMfaEnforced } from "@/lib/auth/mfa";
import { countMyAlerts } from "@/modules/congregation/queries";
import { kickDueMessages } from "@/modules/messages/deliver";
import { ViewBeacon } from "@/modules/page-views/components/view-beacon";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
	title: { default: "Heart City Church", template: "%s · Heart City Church" },
	manifest: "/manifests/my.webmanifest",
	appleWebApp: {
		capable: true,
		title: "Heart City",
		statusBarStyle: "default",
	},
	icons: { apple: "/icons/my-180.png" },
};

export const viewport: Viewport = {
	themeColor: [
		{ media: "(prefers-color-scheme: light)", color: "#ffffff" },
		{ media: "(prefers-color-scheme: dark)", color: "#000000" },
	],
};

function initialsFor(first: string, last: string, email: string): string {
	const fromName = `${first.trim()[0] ?? ""}${last.trim()[0] ?? ""}`;
	return (fromName || email.trim()[0] || "?").toUpperCase();
}

export default async function CongregationLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	// Scheduled church messages that are due go out after this page (§ 115).
	kickDueMessages();
	const name = `${user.firstName} ${user.lastName}`.trim() || user.email;
	const alertCount = await countMyAlerts(user);
	return (
		<div className="hc-warm flex min-h-dvh flex-col">
			<NavProgress />
			<CongregationHeader
				alertCount={alertCount}
				user={{
					initials: initialsFor(user.firstName, user.lastName, user.email),
					name,
					email: user.email,
					role: user.role === "planner" ? "leader" : user.role,
					isAdmin: user.role === "admin",
					personId: user.personId,
					canSignOut: Boolean(user.authUserId),
					showTwoStep: isMfaEnforced(),
				}}
			/>
			<div className="hc-content mx-auto w-full max-w-3xl flex-1 px-4 pt-5 pb-32 sm:px-6 md:max-w-6xl md:px-8 md:pb-36">
				{children}
				<ViewBeacon />
			</div>
			<CongregationNav />
		</div>
	);
}
