// "More about" section of a profile: the church's custom fields.
import { ListPlus, Pencil } from "lucide-react";
import Link from "next/link";
import type { ProfileField } from "@/modules/custom-fields/queries";

export function MoreCard({
	personId,
	fields,
	canEdit,
}: {
	personId: string;
	fields: ProfileField[];
	canEdit: boolean;
}) {
	return (
		<section
			id="more"
			className="scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-5"
		>
			<div className="mb-3 flex items-center gap-2">
				<ListPlus className="size-4 text-muted-foreground" aria-hidden />
				<h2 className="flex-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
					More
				</h2>
				{canEdit ? (
					<Link
						href={`/people/${personId}/fields`}
						className="inline-flex items-center gap-1 font-medium text-primary text-sm hover:underline"
					>
						<Pencil className="size-3.5" aria-hidden /> Edit
					</Link>
				) : null}
			</div>
			<dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2.5 text-sm">
				{fields.map((f) => (
					<div key={f.id} className="contents">
						<dt className="text-muted-foreground">{f.name}</dt>
						<dd className="min-w-0 break-words">
							{f.display ?? <span className="text-muted-foreground">—</span>}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
