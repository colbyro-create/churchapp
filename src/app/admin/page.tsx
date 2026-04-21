import Link from "next/link";

export const dynamic = "force-dynamic";

export default function AdminIndexPage() {
	return (
		<main className="flex flex-col gap-4">
			<h2 className="font-medium text-lg">Admin console</h2>
			<p className="text-muted-foreground text-sm">
				More admin sections (Users, Audit log) will land as MVP progresses.
			</p>
			<ul className="list-disc space-y-1 pl-6 text-sm">
				<li>
					<Link href="/admin/campuses" className="underline">
						Campuses
					</Link>{" "}
					— manage locations, timezones, and defaults.
				</li>
			</ul>
		</main>
	);
}
