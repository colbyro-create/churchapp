import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { PersonAvatar } from "@/modules/people/components/person-avatar";
import { initials } from "@/modules/people/display";
import { photoUrl } from "@/modules/people/photo-url";
import { listMembershipStatuses, listPeople } from "@/modules/people/queries";
import { tagPeopleFormAction } from "@/modules/tags/actions";
import { SelectAll } from "@/modules/tags/components/select-all";
import { TagChip } from "@/modules/tags/components/tag-chip";
import { listTags } from "@/modules/tags/queries";

export const dynamic = "force-dynamic";

const selectClass =
	"h-9 min-w-0 rounded-xl border border-input bg-transparent px-2.5 text-sm";

export default async function PeopleListPage({
	searchParams,
}: {
	searchParams: Promise<{ q?: string; tag?: string; status?: string }>;
}) {
	const user = await getCurrentUser();
	const { q, tag, status } = await searchParams;
	const seeTags = can(user, "tags.read");
	const canApply = can(user, "tags.apply");
	const [people, tags, statuses] = await Promise.all([
		listPeople(user, { search: q, tagId: tag, statusId: status }),
		seeTags ? listTags(user) : Promise.resolve([]),
		listMembershipStatuses(user),
	]);
	const photos = new Map(
		await Promise.all(
			people.map(async (p) => [p.id, await photoUrl(p.photoKey)] as const),
		),
	);
	const filtered = Boolean(q || tag || status);
	const here = new URLSearchParams(
		Object.entries({ q, tag, status }).filter((e): e is [string, string] =>
			Boolean(e[1]),
		),
	).toString();
	const returnTo = here ? `/people?${here}` : "/people";
	const tagName = tags.find((t) => t.id === tag)?.name;
	const bulk = canApply && tags.length > 0 && people.length > 0;

	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-5">
			<div className="flex items-center gap-6">
				<Link
					href="/browse"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Browse
				</Link>
				<div className="ml-auto flex gap-2">
					{seeTags ? (
						<Button asChild size="sm" variant="outline">
							<Link href="/people/tags">Tags</Link>
						</Button>
					) : null}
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

			<form method="get" className="flex flex-wrap gap-2">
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
			</form>

			<p className="text-muted-foreground text-xs">
				{people.length} {people.length === 1 ? "person" : "people"}
				{q ? ` matching "${q}"` : ""}
				{tagName ? ` tagged ${tagName}` : ""}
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
				<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{people.map((p) => (
						<li key={p.id} className="flex items-center">
							{bulk ? (
								<label className="flex items-center self-stretch pl-4">
									<span className="sr-only">
										Select {p.firstName} {p.lastName}
									</span>
									<input
										type="checkbox"
										name="personIds"
										value={p.id}
										form="bulk"
										className="size-4 accent-primary"
									/>
								</label>
							) : null}
							<Link
								href={`/people/${p.id}`}
								className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-muted/50"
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
									{p.tags.length > 0 ? (
										<div className="mt-1 flex flex-wrap gap-1">
											{p.tags.map((t) => (
												<TagChip key={t.id} name={t.name} />
											))}
										</div>
									) : null}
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
