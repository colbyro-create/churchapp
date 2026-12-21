import { Combine } from "lucide-react";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { PeopleRows } from "@/modules/people/components/people-rows";
import { photoUrl } from "@/modules/people/photo-url";
import { listMembershipStatuses, listPeople } from "@/modules/people/queries";
import { isMissingField, MISSING_LABEL } from "@/modules/stats/compute";
import { tagPeopleFormAction } from "@/modules/tags/actions";
import { SelectAll } from "@/modules/tags/components/select-all";
import { listTags } from "@/modules/tags/queries";

export const dynamic = "force-dynamic";

const selectClass =
	"h-11 min-w-0 rounded-xl border border-input bg-transparent px-2.5 text-base";

export default async function PeopleListPage({
	searchParams,
}: {
	searchParams: Promise<{
		q?: string;
		tag?: string;
		status?: string;
		missing?: string;
	}>;
}) {
	const user = await getCurrentUser();
	const { q, tag, status, missing: missingParam } = await searchParams;
	const missing = isMissingField(missingParam) ? missingParam : undefined;
	const seeTags = can(user, "tags.read");
	const canApply = can(user, "tags.apply");
	const [people, tags, statuses] = await Promise.all([
		listPeople(user, { search: q, tagId: tag, statusId: status, missing }),
		seeTags ? listTags(user) : Promise.resolve([]),
		listMembershipStatuses(user),
	]);
	const photos = new Map(
		await Promise.all(
			people.map(async (p) => [p.id, await photoUrl(p.photoKey)] as const),
		),
	);
	const filtered = Boolean(q || tag || status || missing);
	const here = new URLSearchParams(
		Object.entries({ q, tag, status, missing }).filter(
			(e): e is [string, string] => Boolean(e[1]),
		),
	).toString();
	const returnTo = here ? `/people?${here}` : "/people";
	const tagName = tags.find((t) => t.id === tag)?.name;
	const saveAsList = new URLSearchParams([
		...(tag ? [["tagsAll", tag]] : []),
		...(status ? [["statusIds", status]] : []),
	]).toString();
	const bulk = canApply && tags.length > 0 && people.length > 0;

	return (
		<main className="flex w-full flex-col gap-5">
			<div className="flex items-center gap-6">
				<BackLink href="/browse">Browse</BackLink>
				<div className="ml-auto flex flex-wrap gap-2">
					{can(user, "people.merge") ? (
						<Button asChild size="sm" variant="outline">
							<Link href="/people/duplicates">
								<Combine className="size-4" aria-hidden="true" /> Merge
								duplicates
							</Link>
						</Button>
					) : null}
					{can(user, "people.create") ? (
						<Button asChild size="sm">
							<Link href="/people/new">New person</Link>
						</Button>
					) : null}
				</div>
			</div>

			<form method="get" className="flex flex-wrap gap-2">
				{missing ? (
					<input type="hidden" name="missing" value={missing} />
				) : null}
				<Input
					name="q"
					placeholder="Search by name or email"
					defaultValue={q ?? ""}
					className="w-full sm:max-w-xs"
				/>
				{seeTags && tags.length > 0 ? (
					<select
						name="tag"
						defaultValue={tag ?? ""}
						aria-label="Tag"
						className={selectClass}
					>
						<option value="">Any tag</option>
						{tags.map((t) => (
							<option key={t.id} value={t.id}>
								{t.name}
							</option>
						))}
					</select>
				) : null}
				<select
					name="status"
					defaultValue={status ?? ""}
					aria-label="Status"
					className={selectClass}
				>
					<option value="">Any status</option>
					{statuses.map((s) => (
						<option key={s.id} value={s.id}>
							{s.name}
						</option>
					))}
				</select>
				<Button type="submit" variant="outline" size="default">
					Search
				</Button>
				{filtered ? (
					<Button type="button" variant="ghost" size="default" asChild>
						<Link href="/people">Clear</Link>
					</Button>
				) : null}
				{(tag || status) && can(user, "lists.manage") ? (
					<Button type="button" variant="ghost" size="default" asChild>
						<Link href={`/people/lists/new?${saveAsList}`}>Save as list</Link>
					</Button>
				) : null}
			</form>

			<p className="text-muted-foreground text-xs">
				{people.length} {people.length === 1 ? "person" : "people"}
				{q ? ` matching "${q}"` : ""}
				{tagName ? ` tagged ${tagName}` : ""}
				{missing
					? ` with no ${MISSING_LABEL[missing].toLowerCase()} on file`
					: ""}
				{people.length === 100 ? " (showing the first 100)" : ""}
			</p>

			{bulk ? (
				<form
					id="bulk"
					action={tagPeopleFormAction}
					className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3"
				>
					<input type="hidden" name="returnTo" value={returnTo} />
					<SelectAll form="bulk" />
					<span className="flex-1" />
					<select
						name="tagId"
						required
						defaultValue={tag ?? ""}
						aria-label="Tag to add or remove"
						className={selectClass}
					>
						<option value="" disabled>
							Choose a tag…
						</option>
						{tags.map((t) => (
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

			{people.length === 0 ? (
				<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
					{filtered
						? "No people match these filters."
						: "No people yet. Import from Planning Center or add one."}
				</p>
			) : (
				<PeopleRows
					people={people}
					photos={photos}
					bulkForm={bulk ? "bulk" : undefined}
				/>
			)}
		</main>
	);
}
