// The People list rows (avatar, name, contact, tags, status). Server
// component shared by /people and saved lists.
import Link from "next/link";
import { PersonAvatar } from "@/modules/people/components/person-avatar";
import { initials } from "@/modules/people/display";
import type { PersonListRow } from "@/modules/people/queries";
import { TagChip } from "@/modules/tags/components/tag-chip";

export function PeopleRows({
	people,
	photos,
	bulkForm,
}: {
	people: PersonListRow[];
	photos: Map<string, string | null>;
	/** id of a form the row checkboxes belong to (bulk tagging). */
	bulkForm?: string;
}) {
	return (
		<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
			{people.map((p) => (
				<li key={p.id} className="flex items-center">
					{bulkForm ? (
						<label className="flex items-center self-stretch pl-4">
							<span className="sr-only">
								Select {p.firstName} {p.lastName}
							</span>
							<input
								type="checkbox"
								name="personIds"
								value={p.id}
								form={bulkForm}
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
	);
}
