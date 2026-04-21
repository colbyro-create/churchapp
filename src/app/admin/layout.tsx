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
		<div className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 p-8">
			<header className="flex items-baseline gap-6 border-b pb-4">
				<Link
					href="/"
					className="text-sm text-muted-foreground hover:underline"
				>
					← Home
				</Link>
				<h1 className="font-semibold text-2xl tracking-tight">Admin</h1>
				<nav className="ml-auto flex gap-4 text-sm">
					<Link href="/admin/campuses" className="hover:underline">
						Campuses
					</Link>
					<Link href="/admin/users" className="hover:underline">
						Users
					</Link>
					<Link href="/admin/audit" className="hover:underline">
						Audit log
					</Link>
				</nav>
			</header>
			{children}
		</div>
	);
}
