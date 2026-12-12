import { Mail, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { deleteListFormAction } from "@/modules/lists/actions";
import { summarize } from "@/modules/lists/describe";
import { ruleOptions } from "@/modules/lists/page-data";
import {
	getSavedList,
	LIST_RESULT_LIMIT,
	runListRules,
} from "@/modules/lists/queries";
import { PeopleRows } from "@/modules/people/components/people-rows";
import { photoUrl } from "@/modules/people/photo-url";
import { tagPeopleFormAction } from "@/modules/tags/actions";
import { SelectAll } from "@/modules/tags/components/select-all";

export const dynamic = "force-dynamic";

export default async function SavedListPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const list = await getSavedList(user, id);
	if (!list) notFound();
	const [{ rows, total }, options] = await Promise.all([
		runListRules(user, list.rules),
		ruleOptions(user),
	]);
	const photos = new Map(
		await Promise.all(
			rows.map(async (p) => [p.id, await photoUrl(p.photoKey)] as const),
		),
	);
	const bulk =
		can(user, "tags.apply") && options.tags.length > 0 && rows.length > 0;

	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-5">
			<Link
				href="/people/lists"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Lists
			</Link>
			<header className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 sm:p-5">
				<div className="flex items-start gap-3">
					<div className="min-w-0 flex-1">
						<h1 className="font-bold font-heading text-2xl">{list.name}</h1>
						<p className="text-muted-foreground text-sm">
							{total} {total === 1 ? "person" : "people"} · by{" "}
							{list.ownerName || "someone"}
						</p>
					</div>
					{can(user, "email.send") ? (
						<Button asChild size="sm" variant="outline">
							<Link href={`/people/email/new?list=${id}`}>
								<Mail className="size-4" aria-hidden /> Email
							</Link>
						</Button>
					) : null}
					{list.canEdit ? (
						<Button asChild size="sm" variant="outline">
							<Link href={`/people/lists/${id}/edit`}>
								<Pencil className="size-4" aria-hidden /> Edit
							</Link>
						</Button>
					) : null}
				</div>
				<ul className="flex flex-wrap gap-1.5">
					{summarize(list.rules, options).map((s) => (
						<li
							key={s}
							className="rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground text-xs"
						>
							{s}
						</li>
					))}
				</ul>
			</header>

			{bulk ? (
				<form
					id="bulk"
					action={tagPeopleFormAction}
					className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3"
				>
					<input type="hidden" name="returnTo" value={`/people/lists/${id}`} />
					<SelectAll form="bulk" />
					<span className="flex-1" />
					<select
						name="tagId"
						required
						defaultValue=""
						aria-label="Tag to add or remove"
						className="h-9 min-w-0 rounded-xl border border-input bg-transparent px-2.5 text-sm"
					>
						<option value="" disabled>
							Choose a tag…
						</option>
						{options.tags.map((t) => (
							<option key={t.id} value={t.id}>
								{t.name}
							</option>
						))}
					</select>
					<Button type="submit" name="mode" value="add" size="sm">
						Add tag
					</Button>
					<Button
						type="submit"
						name="mode"
						value="remove"
						size="sm"
						variant="outline"
					>
						Remove tag
					</Button>
				</form>
			) : null}

			{rows.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					Nobody matches this list right now.
				</p>
			) : (
				<PeopleRows
					people={rows}
					photos={photos}
					bulkForm={bulk ? "bulk" : undefined}
				/>
			)}
			{total > rows.length ? (
				<p className="text-muted-foreground text-xs">
					Showing the first {LIST_RESULT_LIMIT} of {total}.
				</p>
			) : null}

			{list.canEdit ? (
				<form action={deleteListFormAction} className="self-start">
					<input type="hidden" name="listId" value={id} />
					<Button
						type="submit"
						variant="ghost"
						size="sm"
						className="text-destructive"
					>
						Delete this list
					</Button>
				</form>
			) : null}
		</main>
	);
}
