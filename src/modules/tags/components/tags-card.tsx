// Tags section of a profile. Server component; leaders only.
import { Tag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tagPeopleFormAction } from "@/modules/tags/actions";
import type { TagChip as Chip } from "@/modules/tags/queries";
import { TagChip } from "./tag-chip";

export function TagsCard({
	personId,
	tags,
	available,
	canApply,
}: {
	personId: string;
	tags: Chip[];
	/** Active tags not yet on this person (shown in the add picker). */
	available: Chip[];
	canApply: boolean;
}) {
	const returnTo = `/people/${personId}#tags`;
	return (
		<section
			id="tags"
			className="scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-5"
		>
			<div className="mb-3 flex items-center gap-2">
				<Tag className="size-4 text-muted-foreground" aria-hidden />
				<h2 className="font-semibold text-muted-foreground text-xs uppercase tracking-wide">
					Tags
				</h2>
			</div>
			{tags.length === 0 ? (
				<p className="text-muted-foreground text-sm">No tags.</p>
			) : (
				<ul className="flex flex-wrap gap-1.5">
					{tags.map((t) => (
						<li key={t.id} className="flex items-center">
							<TagChip
								name={t.name}
								href={`/people?tag=${t.id}`}
								className={canApply ? "rounded-r-none border-r-0" : ""}
							/>
							{canApply ? (
								<form action={tagPeopleFormAction}>
									<input type="hidden" name="tagId" value={t.id} />
									<input type="hidden" name="personIds" value={personId} />
									<input type="hidden" name="mode" value="remove" />
									<input type="hidden" name="returnTo" value={returnTo} />
									<button
										type="submit"
										aria-label={`Remove tag ${t.name}`}
										className="grid h-[22px] place-items-center rounded-r-full border border-primary/30 bg-primary/10 px-1.5 text-primary hover:bg-primary/25"
									>
										<X className="size-3" aria-hidden />
									</button>
								</form>
							) : null}
						</li>
					))}
				</ul>
			)}
			{canApply && available.length > 0 ? (
				<form action={tagPeopleFormAction} className="mt-3 flex gap-2">
					<input type="hidden" name="personIds" value={personId} />
					<input type="hidden" name="mode" value="add" />
					<input type="hidden" name="returnTo" value={returnTo} />
					<select
						name="tagId"
						required
						defaultValue=""
						aria-label="Add a tag"
						className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-transparent px-2.5 text-base"
					>
						<option value="" disabled>
							Add a tag…
						</option>
						{available.map((t) => (
							<option key={t.id} value={t.id}>
								{t.name}
							</option>
						))}
					</select>
					<Button type="submit" size="sm" variant="outline">
						Add
					</Button>
				</form>
			) : null}
		</section>
	);
}
