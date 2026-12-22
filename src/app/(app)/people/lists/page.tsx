import { ListFilter } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listSavedLists } from "@/modules/lists/queries";

export const dynamic = "force-dynamic";

export default async function SavedListsPage() {
	const user = await getCurrentUser();
	if (!can(user, "lists.read")) notFound();
	const lists = await listSavedLists(user);

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/people", label: "People" }}
				title="Lists"
				description="Saved sets of rules, like “Visitors who first connected in the last 30 days”. A list updates itself every time you open it."
				actions={
					can(user, "lists.manage") ? (
						<Button asChild>
							<Link href="/people/lists/new">New list</Link>
						</Button>
					) : null
				}
			/>

			{lists.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No lists yet.
				</p>
			) : (
				<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{lists.map((l) => (
						<li key={l.id}>
							<Link
								href={`/people/lists/${l.id}`}
								className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
							>
								<ListFilter
									className="size-5 shrink-0 text-primary"
									aria-hidden
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium">{l.name}</p>
									<p className="truncate text-muted-foreground text-xs">
										By {l.ownerName || "someone"}
									</p>
								</div>
								<span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-muted-foreground text-xs">
									{l.count} {l.count === 1 ? "person" : "people"}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
