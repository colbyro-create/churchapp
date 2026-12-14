// "Who's this for?" — pick anyone in your household (docs/07 § 92), like
// choosing attendees in Planning Center. Used by group joins and serve-team
// requests; event sign-ups pick per spot inside RegisterFlow. Each person
// is a big tappable row with initials; you're ticked by default. People who
// can't be picked (already in, or a child where only adults may ask) show
// greyed out with the reason. "Add a child to my family" links to the
// family page and comes back here.

import { UserPlus } from "lucide-react";
import Link from "next/link";

export type PickPerson = {
	id: string;
	name: string;
	isSelf: boolean;
	isChild: boolean;
	/** Why they can't be picked (greyed out), e.g. "Already in". */
	blocked?: string | null;
};

function initials(name: string) {
	const parts = name.trim().split(/\s+/);
	return `${parts[0]?.[0] ?? ""}${parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : ""}`.toUpperCase();
}

export function HouseholdPicker({
	people,
	name = "personId",
	legend = "Who's this for?",
	addHref,
}: {
	people: PickPerson[];
	/** Form field name; one value per ticked person. */
	name?: string;
	legend?: string;
	/** "Add a child to my family" (household grown-ups only). */
	addHref?: string | null;
}) {
	const open = people.filter((p) => !p.blocked);
	return (
		<fieldset className="flex flex-col gap-2">
			<legend className="mb-1 font-bold font-heading text-sm">{legend}</legend>
			<ul className="flex flex-col gap-2">
				{people.map((p) => {
					const off = !!p.blocked;
					return (
						<li key={p.id}>
							<label
								className={`flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-background px-3 py-2 ${
									off
										? "cursor-not-allowed opacity-55"
										: "cursor-pointer has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/10"
								}`}
							>
								<input
									type="checkbox"
									name={name}
									value={p.id}
									disabled={off}
									defaultChecked={
										!off && (p.isSelf || (open.length === 1 && open[0] === p))
									}
									className="size-5 shrink-0 accent-[var(--color-hc-teal)]"
								/>
								<span
									aria-hidden="true"
									className="grid size-10 shrink-0 place-items-center rounded-full bg-hc-deep font-bold font-heading text-sm text-white dark:bg-hc-teal-dark"
								>
									{initials(p.name)}
								</span>
								<span className="min-w-0 flex-1">
									<span className="block truncate font-semibold">
										{p.name}
										{p.isSelf ? (
											<span className="font-normal text-muted-foreground">
												{" "}
												(you)
											</span>
										) : null}
									</span>
									{p.blocked ? (
										<span className="block text-muted-foreground text-xs">
											{p.blocked}
										</span>
									) : p.isChild ? (
										<span className="block text-muted-foreground text-xs">
											Child
										</span>
									) : null}
								</span>
							</label>
						</li>
					);
				})}
			</ul>
			{addHref ? (
				<Link
					href={addHref}
					className="inline-flex h-11 items-center gap-2 self-start rounded-full border border-border px-4 font-semibold text-sm hover:bg-muted"
				>
					<UserPlus className="size-4" aria-hidden="true" /> Add a child to my
					family
				</Link>
			) : null}
		</fieldset>
	);
}

/** Link to add a child, coming back to `back` after. */
export function addChildHref(back: string): string {
	return `/my/family/add-child?back=${encodeURIComponent(back)}`;
}
