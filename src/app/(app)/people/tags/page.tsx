import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	createTagFormAction,
	renameTagFormAction,
	setTagActiveFormAction,
} from "@/modules/tags/actions";
import { listTags } from "@/modules/tags/queries";

export const dynamic = "force-dynamic";

export default async function TagsPage() {
	const user = await getCurrentUser();
	if (!can(user, "tags.read")) notFound();
	const manage = can(user, "tags.manage");
	const tags = await listTags(user, { includeArchived: manage });

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/people"
				className="text-muted-foreground text-sm hover:underline"
			>
				← People
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Tags</h1>
				<p className="text-muted-foreground text-sm">
					Labels for grouping people, like &ldquo;Baptism class&rdquo; or
					&ldquo;New this month&rdquo;. Only leaders see tags; they&rsquo;re
					never shown to the person.
				</p>
			</div>

			{manage ? (
				<form
					action={createTagFormAction}
					className="flex gap-2 rounded-2xl border border-border bg-card p-3"
				>
					<label htmlFor="new-tag" className="sr-only">
						New tag name
					</label>
					<Input
						id="new-tag"
						name="name"
						required
						maxLength={40}
						placeholder="New tag name"
						className="flex-1"
					/>
					<Button type="submit">Add</Button>
				</form>
			) : null}

			{tags.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No tags yet.
				</p>
			) : (
				<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{tags.map((t) => (
						<li key={t.id} className="flex flex-col gap-2 px-4 py-3">
							<div className="flex items-center gap-3">
								<Link
									href={`/people?tag=${t.id}`}
									className={`min-w-0 flex-1 truncate font-medium hover:underline ${t.isActive ? "" : "text-muted-foreground line-through"}`}
								>
									{t.name}
								</Link>
								<span className="shrink-0 text-muted-foreground text-xs">
									{t.count} {t.count === 1 ? "person" : "people"}
								</span>
							</div>
							{manage ? (
								<div className="flex flex-wrap items-center gap-2">
									<form
										action={renameTagFormAction}
										className="flex flex-1 gap-2"
									>
										<input type="hidden" name="tagId" value={t.id} />
										<label htmlFor={`rename-${t.id}`} className="sr-only">
											Rename {t.name}
										</label>
										<Input
											id={`rename-${t.id}`}
											name="name"
											required
											maxLength={40}
											defaultValue={t.name}
											className="h-8 min-w-0 flex-1 text-sm"
										/>
										<Button type="submit" size="sm" variant="outline">
											Rename
										</Button>
									</form>
									<form action={setTagActiveFormAction}>
										<input type="hidden" name="tagId" value={t.id} />
										<input
											type="hidden"
											name="isActive"
											value={t.isActive ? "false" : "true"}
										/>
										<Button type="submit" size="sm" variant="ghost">
											{t.isActive ? "Archive" : "Restore"}
										</Button>
									</form>
								</div>
							) : null}
						</li>
					))}
				</ul>
			)}
			{manage ? (
				<p className="text-muted-foreground text-xs">
					Archiving hides a tag everywhere but keeps who had it, so you can
					restore it later.
				</p>
			) : null}
		</main>
	);
}
