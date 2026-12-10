import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	deleteGroupTagFormAction,
	saveGroupTagFormAction,
} from "@/modules/groups/actions";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { listGroupTags } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group tags" };
export const dynamic = "force-dynamic";

export default async function GroupTagsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "group.manage")) notFound();
	const { msg } = await searchParams;
	const tags = await listGroupTags(user);
	const byCategory = new Map<string, typeof tags>();
	for (const t of tags) {
		const k = t.category ?? "Other";
		byCategory.set(k, [...(byCategory.get(k) ?? []), t]);
	}
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/groups"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Groups
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Group tags</h1>
				<p className="text-muted-foreground text-sm">
					Tags help people filter “Find a group” — for example category “Stage
					of Life” with tags “Young Adult”, “Married”, “Parents”. Put them on a
					group in its Settings.
				</p>
			</div>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			<section className="rounded-3xl border border-border bg-card p-4">
				<h2 className="mb-3 font-semibold text-sm">Add a tag</h2>
				<form
					action={saveGroupTagFormAction}
					className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
				>
					<Input
						name="category"
						maxLength={60}
						placeholder="Category (optional), e.g. Stage of Life"
						aria-label="Category"
					/>
					<Input
						name="name"
						required
						maxLength={60}
						placeholder="Tag, e.g. Young Adult"
						aria-label="Tag name"
					/>
					<Button type="submit">Add</Button>
				</form>
			</section>
			{tags.length === 0 ? (
				<p className="text-muted-foreground text-sm">No tags yet.</p>
			) : (
				[...byCategory].map(([cat, list]) => (
					<section key={cat} className="flex flex-col gap-2">
						<h2 className="font-semibold text-muted-foreground text-sm uppercase tracking-wide">
							{cat}
						</h2>
						<ul className="flex flex-col gap-2">
							{list.map((t) => (
								<li
									key={t.id}
									className="flex flex-wrap items-center gap-2 rounded-3xl border border-border bg-card p-3"
								>
									<form
										action={saveGroupTagFormAction}
										className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
									>
										<input type="hidden" name="id" value={t.id} />
										<Input
											name="category"
											maxLength={60}
											defaultValue={t.category ?? ""}
											placeholder="Category"
											aria-label="Category"
											className="w-40"
										/>
										<Input
											name="name"
											required
											maxLength={60}
											defaultValue={t.name}
											aria-label="Tag name"
											className="w-40"
										/>
										<Button type="submit" size="sm" variant="outline">
											Save
										</Button>
										<span className="text-muted-foreground text-xs">
											{t.groupCount} {t.groupCount === 1 ? "group" : "groups"}
										</span>
									</form>
									<form action={deleteGroupTagFormAction}>
										<input type="hidden" name="tagId" value={t.id} />
										<ConfirmSubmit
											message={`Delete the tag “${t.name}”? It comes off every group.`}
										>
											Delete
										</ConfirmSubmit>
									</form>
								</li>
							))}
						</ul>
					</section>
				))
			)}
		</main>
	);
}
