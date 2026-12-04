import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listPeople } from "@/modules/people/queries";

export const dynamic = "force-dynamic";

export default async function PeopleListPage({
	searchParams,
}: {
	searchParams: Promise<{ q?: string }>;
}) {
	const user = await getCurrentUser();
	const { q } = await searchParams;
	const people = await listPeople(user, { search: q });

	return (
		<main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 p-8">
			<div className="flex items-baseline gap-6">
				<Link
					href="/"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Home
				</Link>
				<h1 className="font-semibold text-2xl tracking-tight">People</h1>
				{can(user, "people.create") && (
					<div className="ml-auto">
						<Button asChild size="sm">
							<Link href="/people/new">New person</Link>
						</Button>
					</div>
				)}
			</div>

			<form method="get" className="flex gap-2">
				<Input
					name="q"
					placeholder="Search by name or email"
					defaultValue={q ?? ""}
					className="max-w-xs"
				/>
				<Button type="submit" variant="outline" size="default">
					Search
				</Button>
				{q ? (
					<Button type="button" variant="ghost" size="default" asChild>
						<Link href="/people">Clear</Link>
					</Button>
				) : null}
			</form>

			<p className="text-muted-foreground text-xs">
				{people.length} {people.length === 1 ? "result" : "results"}
				{q ? ` for "${q}"` : ""}
			</p>

			{people.length === 0 ? (
				<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
					{q
						? "No people match that search."
						: "No people yet. Run pnpm db:seed to populate, or add one."}
				</p>
			) : (
				<table className="w-full border-collapse text-sm">
					<thead>
						<tr className="border-b text-left text-muted-foreground text-xs uppercase tracking-wide">
							<th className="py-2 pr-4 font-medium">Name</th>
							<th className="py-2 pr-4 font-medium">Email</th>
							<th className="py-2 pr-4 font-medium">Phone</th>
							<th className="py-2 pr-4 font-medium">Campus</th>
						</tr>
					</thead>
					<tbody>
						{people.map((p) => (
							<tr key={p.id} className="border-b last:border-b-0">
								<td className="py-3 pr-4 font-medium">
									<Link href={`/people/${p.id}`} className="hover:underline">
										{p.lastName}, {p.firstName}
									</Link>
								</td>
								<td className="py-3 pr-4 text-muted-foreground">
									{p.email ?? "—"}
								</td>
								<td className="py-3 pr-4 text-muted-foreground">
									{p.phone ?? "—"}
								</td>
								<td className="py-3 pr-4 text-muted-foreground">
									{p.campus.name}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</main>
	);
}
