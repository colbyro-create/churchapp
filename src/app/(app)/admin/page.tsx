import Link from "next/link";

export const dynamic = "force-dynamic";

export default function AdminIndexPage() {
	return (
		<main className="flex flex-col gap-4">
			<h2 className="font-medium text-lg">Admin console</h2>
			<ul className="list-disc space-y-1 pl-6 text-sm">
				<li>
					<Link href="/admin/campuses" className="underline">
						Campuses
					</Link>{" "}
					— manage locations, timezones, and defaults.
				</li>
				<li>
					<Link href="/admin/users" className="underline">
						Users
					</Link>{" "}
					— list and change roles (admin / planner / member).
				</li>
				<li>
					<Link href="/admin/audit" className="underline">
						Audit log
					</Link>{" "}
					— append-only record of sensitive actions.
				</li>
			</ul>
		</main>
	);
}
