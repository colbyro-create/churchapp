// Leader app shell: sticky header (page title + account menu) and the
// floating pill / bottom tab nav. Every signed-in page lives under here.

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LeaderNav } from "@/components/shell/leader-nav";
import { allowedModules } from "@/components/shell/module-access";
import { ShellHeader } from "@/components/shell/shell-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isMfaEnforced } from "@/lib/auth/mfa";
import { can } from "@/lib/auth/permissions";
import {
	isServicesPath,
	leadsATeam,
	memberDestination,
	PATH_HEADER,
	usesCongregationApp,
} from "@/lib/congregation";
import { kickDueMessages } from "@/modules/messages/deliver";

export const dynamic = "force-dynamic";

function initialsFor(first: string, last: string, email: string): string {
	const fromName = `${first.trim()[0] ?? ""}${last.trim()[0] ?? ""}`;
	return (fromName || email.trim()[0] || "?").toUpperCase();
}

export default async function AppLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	// Scheduled church messages that are due go out after this page (§ 115).
	kickDueMessages();
	// Members use the congregation app (docs/07 § 33) — except serve team
	// leaders, who may open the Services pages for their team (§ 95).
	if (usesCongregationApp(user.role)) {
		const opened = (await headers()).get(PATH_HEADER) ?? "/";
		if (!(leadsATeam(user) && isServicesPath(opened))) {
			redirect(memberDestination(opened, user.personId));
		}
	}
	const name = `${user.firstName} ${user.lastName}`.trim() || user.email;
	return (
		<div className="hc-app-bg flex min-h-dvh flex-col">
			<ShellHeader
				user={{
					initials: initialsFor(user.firstName, user.lastName, user.email),
					name,
					email: user.email,
					role: user.role === "planner" ? "leader" : user.role,
					isAdmin: user.role === "admin",
					personId: user.personId,
					canSignOut: Boolean(user.authUserId),
					showTwoStep: isMfaEnforced(),
					canConnectClaude: can(user, "assistant.connect"),
				}}
				app="leader"
				sections={
					// A member who leads a serve team only gets Services here.
					usesCongregationApp(user.role)
						? ["services"]
						: Object.entries(allowedModules(user))
								.filter(([, ok]) => ok)
								.map(([k]) => k)
				}
			/>
			<div className="w-full flex-1 px-4 pt-6 pb-32 sm:px-6 lg:px-8">
				{children}
			</div>
			<LeaderNav />
		</div>
	);
}
