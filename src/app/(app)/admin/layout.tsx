// Admin-section layout — gate the entire /admin route group.
//
// Coarse role gate at the edge: if you're not an admin, you don't see this
// section exists. Real data-layer authorization still happens inside each
// action/query via requirePermission — this layout is a UX shortcut,
// not a security boundary.

import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	if (user.role !== "admin") {
		redirect("/");
	}

	return (
		<div className="flex w-full flex-col gap-6">
			<nav
				aria-label="Account settings"
				className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 text-sm"
			>
				{[
					{ href: "/admin", label: "Overview" },
					{ href: "/admin/users", label: "Users & roles" },
					{ href: "/admin/audit", label: "Audit log" },
					{ href: "/admin/campuses", label: "Location" },
					{ href: "/admin/notifications", label: "Notifications" },
					{ href: "/admin/home", label: "Home picture" },
					{ href: "/claude", label: "Connect Claude" },
				].map((t) => (
					<Link
						key={t.href}
						href={t.href}
						className="shrink-0 rounded-full border border-border bg-card px-3.5 py-1.5 font-medium text-muted-foreground hover:border-primary hover:text-foreground"
					>
						{t.label}
					</Link>
				))}
			</nav>
			{children}
		</div>
	);
}
