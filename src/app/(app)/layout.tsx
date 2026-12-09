// Leader app shell: sticky header (page title + account menu) and the
// floating pill / bottom tab nav. Every signed-in page lives under here.

import { LeaderNav } from "@/components/shell/leader-nav";
import { ShellHeader } from "@/components/shell/shell-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isMfaEnforced } from "@/lib/auth/mfa";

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
				}}
			/>
			<div className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-32 sm:px-6">
				{children}
			</div>
			<LeaderNav />
		</div>
	);
}
