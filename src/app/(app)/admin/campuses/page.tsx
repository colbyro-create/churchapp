import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	setDefaultCampusFormAction,
	toggleCampusActiveFormAction,
} from "@/modules/campuses/actions";
import { listCampuses } from "@/modules/campuses/queries";

export const dynamic = "force-dynamic";

export default async function CampusesListPage() {
	const user = await getCurrentUser();
	const campuses = await listCampuses(user);

	return (
		<main className="flex flex-col gap-4">
			<div className="flex items-baseline justify-between">
				<h2 className="font-medium text-lg">Campuses</h2>
				<p className="text-muted-foreground text-xs">
					{campuses.length} total · {campuses.filter((c) => c.isActive).length}{" "}
					active
				</p>
			</div>

			<table className="w-full border-collapse text-sm">
				<thead>
					<tr className="border-b text-left text-muted-foreground text-xs uppercase tracking-wide">
						<th className="py-2 pr-4 font-medium">Name</th>
						<th className="py-2 pr-4 font-medium">Slug</th>
						<th className="py-2 pr-4 font-medium">Timezone</th>
						<th className="py-2 pr-4 font-medium">Default</th>
						<th className="py-2 pr-4 font-medium">Active</th>
						<th className="py-2 font-medium">Actions</th>
					</tr>
				</thead>
				<tbody>
					{campuses.map((campus) => (
						<tr key={campus.id} className="border-b last:border-b-0">
							<td className="py-3 pr-4 font-medium">{campus.name}</td>
							<td className="py-3 pr-4 font-mono text-muted-foreground text-xs">
								{campus.slug}
							</td>
							<td className="py-3 pr-4 font-mono text-xs">{campus.timezone}</td>
							<td className="py-3 pr-4">{campus.isDefault ? "✓" : ""}</td>
							<td className="py-3 pr-4">{campus.isActive ? "✓" : "—"}</td>
							<td className="py-3">
								<div className="flex items-center gap-2">
									<Link
										href={`/admin/campuses/${campus.id}/edit`}
										className="text-xs underline"
									>
										Edit
									</Link>
									{!campus.isDefault && campus.isActive && (
										<form action={setDefaultCampusFormAction}>
											<input type="hidden" name="id" value={campus.id} />
											<Button
												type="submit"
												size="sm"
												variant="ghost"
												className="h-7 text-xs"
											>
												Set default
											</Button>
										</form>
									)}
									<form action={toggleCampusActiveFormAction}>
										<input type="hidden" name="id" value={campus.id} />
										<input
											type="hidden"
											name="isActive"
											value={campus.isActive ? "false" : "true"}
										/>
										<Button
											type="submit"
											size="sm"
											variant="ghost"
											className="h-7 text-xs"
										>
											{campus.isActive ? "Deactivate" : "Activate"}
										</Button>
									</form>
								</div>
							</td>
						</tr>
					))}
				</tbody>
			</table>

			{campuses.length === 0 && (
				<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
					No campuses yet. Run <code className="font-mono">pnpm db:seed</code>{" "}
					to populate dev fixtures.
				</p>
			)}
		</main>
	);
}
