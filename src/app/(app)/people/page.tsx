import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { PersonAvatar } from "@/modules/people/components/person-avatar";
import { initials } from "@/modules/people/display";
import { photoUrl } from "@/modules/people/photo-url";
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
	const photos = new Map(
		await Promise.all(
			people.map(async (p) => [p.id, await photoUrl(p.photoKey)] as const),
		),
	);

	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-6">
			<div className="flex items-center gap-6">
				<Link
					href="/browse"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Browse
				</Link>
				<div className="ml-auto flex gap-2">
					{can(user, "people.import") ? (
						<Button asChild size="sm" variant="outline">
							<Link href="/people/import">Import</Link>
						</Button>
					) : null}
					{can(user, "people.create") ? (
						<Button asChild size="sm">
							<Link href="/people/new">New person</Link>
						</Button>
					) : null}
				</div>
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
				<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{people.map((p) => (
						<li key={p.id}>
							<Link
								href={`/people/${p.id}`}
								className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
							>
								<PersonAvatar
									url={photos.get(p.id) ?? null}
									initials={initials(p)}
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium">
										{p.lastName}, {p.nickname || p.firstName}
									</p>
									<p className="truncate text-muted-foreground text-sm">
										{[p.email, p.phone].filter(Boolean).join(" · ") || "—"}
									</p>
								</div>
								{p.membershipStatus ? (
									<span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-muted-foreground text-xs">
										{p.membershipStatus.name}
									</span>
								) : null}
							</Link>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
