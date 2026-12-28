// Leader app shell (docs/07 § 117): side menu on iPad and computer, sticky
// header (page title, Search, Tasks, Notifications, account menu), and a
// Home · 3 sections · More bar on phones. Every signed-in page lives here.

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { leaderSections } from "@/components/shell/module-access";
import { NavProgress } from "@/components/shell/nav-progress";
import {
	NAV_FOLD_COOKIE,
	PHONE_BAR_COOKIE,
	parsePhoneBar,
} from "@/components/shell/nav-rules";
import { PhoneBar } from "@/components/shell/phone-bar";
import { getSectionBadges } from "@/components/shell/section-badges";
import { ShellHeader } from "@/components/shell/shell-header";
import { SideNav } from "@/components/shell/side-nav";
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
import { countMyTasks } from "@/modules/workflows/queries";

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
	const sections = leaderSections(user);
	const jar = await cookies();
	// Not awaited: the menus fill their numbers in when these arrive.
	const badges = getSectionBadges(user);
	const showTasks = can(user, "workflow.work");
	const tasks = showTasks
		? countMyTasks(user)
				.then((t) => t?.total ?? 0)
				.catch(() => 0)
		: null;
	return (
		<div className="hc-app-bg flex min-h-dvh">
			<NavProgress />
			<SideNav
				allowed={sections}
				badges={badges}
				initialFolded={jar.get(NAV_FOLD_COOKIE)?.value === "folded"}
			/>
			<div className="flex min-w-0 flex-1 flex-col">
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
					tasks={tasks}
				/>
				<div className="hc-main w-full flex-1 px-4 pt-6 pb-28 sm:px-6 md:pb-12 lg:px-8">
					{children}
				</div>
			</div>
			<PhoneBar
				allowed={sections}
				badges={badges}
				initialBar={parsePhoneBar(jar.get(PHONE_BAR_COOKIE)?.value)}
				showTasks={showTasks}
			/>
		</div>
	);
}
