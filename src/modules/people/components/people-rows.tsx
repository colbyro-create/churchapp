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
							<span
								className={`shrink-0 rounded-full px-2.5 py-0.5 font-semibold text-xs ${statusColor(p.membershipStatus.name)}`}
							>
								{p.membershipStatus.name}
							</span>
						) : null}
					</Link>
				</li>
			))}
		</ul>
	);
}

/** Visitor sunshine, Member teal, Serve Team coral, Staff deep water;
 * anything else stays quiet. */
export function statusColor(name: string): string {
	const n = name.toLowerCase();
	if (n.includes("staff")) return "bg-hc-deep text-white";
	if (n.includes("visitor")) return "bg-hc-sun text-hc-deep";
	if (n.includes("serve")) return "bg-hc-coral text-hc-deep";
	if (n.includes("member")) return "bg-hc-teal text-hc-deep";
	return "bg-muted text-muted-foreground";
}
