// People → Duplicates (docs/07 § 46): records that look like the same
// person. Review and merge, or mark "Not the same person". people.merge.

import { Search, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { displayName } from "@/modules/people/display";
import { getPerson, listPeople } from "@/modules/people/queries";
import { dismissDuplicateFormAction } from "@/modules/people-merge/actions";
import { REASON_LABEL } from "@/modules/people-merge/duplicates";
import {
	type DupSide,
	listDuplicatePairs,
} from "@/modules/people-merge/queries";

export const metadata: Metadata = { title: "Duplicates" };
export const dynamic = "force-dynamic";

function Side({ p }: { p: DupSide }) {
	return (
		<div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
			<Link href={`/people/${p.id}`} className="font-semibold hover:underline">
				{p.name}
			</Link>
			<span className="truncate text-muted-foreground">
				{p.email ?? "No email"}
			</span>
			<span className="text-muted-foreground">{p.phone ?? "No phone"}</span>
			<span className="text-muted-foreground">
				{p.birthdate ? `Born ${p.birthdate}` : "No birthday"}
			</span>
			<span className="flex flex-wrap gap-1 pt-1 text-xs">
				{p.status ? (
					<span className="rounded-md bg-muted px-1.5 py-0.5">{p.status}</span>
				) : null}
				{p.hasAccount ? (
					<span className="rounded-md bg-hc-teal/15 px-1.5 py-0.5 text-hc-teal-dark dark:text-hc-teal">
						Has sign-in
					</span>
				) : null}
				{p.isChild ? (
					<span className="rounded-md bg-hc-sun/25 px-1.5 py-0.5">Child</span>
				) : null}
				<span className="text-muted-foreground">
					Added {p.createdAt.toLocaleDateString("en-US")}
				</span>
			</span>
		</div>
	);
}

export default async function DuplicatesPage({
	searchParams,
}: {
	searchParams: Promise<{ person?: string; q?: string; msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "people.merge")) notFound();
	const { person: personId, q, msg } = await searchParams;
	const person = personId ? await getPerson(user, personId) : null;
	if (personId && !person) notFound();
	const pairs = await listDuplicatePairs(user, { personId: person?.id });
	const results =
		person && q?.trim()
			? (await listPeople(user, { search: q })).filter(
					(r) => r.id !== person.id,
				)
			: [];

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-5">
			<Link
				href={person ? `/people/${person.id}` : "/people"}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {person ? displayName(person) : "People"}
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">
					{person ? `Merge ${displayName(person)} with…` : "Duplicates"}
				</h1>
				<p className="text-muted-foreground text-sm">
					{person
						? "Pick the other record for the same person. You'll see both side by side before anything changes."
						: "Records that look like the same person, most likely first. Review each pair before merging. The import and QR sign-ups can both create these."}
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

			{person ? (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
					<h2 className="font-bold font-heading">Find the other record</h2>
					<form className="flex gap-2">
						<input type="hidden" name="person" value={person.id} />
						<Input
							name="q"
							defaultValue={q ?? ""}
							placeholder="Name or email"
							aria-label="Name or email"
						/>
						<Button type="submit" variant="outline">
							<Search className="size-4" aria-hidden /> Search
						</Button>
					</form>
					{q?.trim() ? (
						results.length ? (
							<ul className="flex flex-col divide-y divide-border">
								{results.map((r) => (
									<li
										key={r.id}
										className="flex items-center justify-between gap-3 py-2"
									>
										<span className="flex min-w-0 items-center gap-2 text-sm">
											<UserRound
												className="size-4 shrink-0 text-muted-foreground"
												aria-hidden
											/>
											<span className="truncate">
												{displayName(r)}
												{r.email ? (
													<span className="text-muted-foreground">
														{" "}
														· {r.email}
													</span>
												) : null}
											</span>
										</span>
										<Button asChild size="sm" variant="outline">
											<Link
												href={`/people/merge?keep=${person.id}&other=${r.id}`}
											>
												Compare
											</Link>
										</Button>
									</li>
								))}
							</ul>
						) : (
							<p className="text-muted-foreground text-sm">No one found.</p>
						)
					) : null}
				</section>
			) : null}

			<section className="flex flex-col gap-3">
				{person ? <h2 className="font-bold font-heading">Suggested</h2> : null}
				{pairs.length === 0 ? (
					<p className="rounded-3xl border border-border bg-card p-5 text-muted-foreground text-sm">
						No likely duplicates found.
					</p>
				) : (
					pairs.map((p) => {
						// Keep the record with a sign-in, else the older one.
						const keepA =
							p.a.hasAccount ||
							(!p.b.hasAccount && p.a.createdAt <= p.b.createdAt);
						const [keep, other] = keepA ? [p.a, p.b] : [p.b, p.a];
						return (
							<article
								key={`${p.aId}|${p.bId}`}
								className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5"
							>
								<div className="flex flex-wrap gap-1.5 text-xs">
									{p.reasons.map((r) => (
										<span
											key={r}
											className="rounded-full bg-muted px-2 py-0.5 font-medium"
										>
											{REASON_LABEL[r]}
										</span>
									))}
								</div>
								<div className="flex flex-col gap-3 sm:flex-row">
									<Side p={p.a} />
									<Side p={p.b} />
								</div>
								<div className="flex flex-wrap items-center gap-2">
									<Button asChild size="sm">
										<Link
											href={`/people/merge?keep=${keep.id}&other=${other.id}`}
										>
											Review &amp; merge
										</Link>
									</Button>
									<form action={dismissDuplicateFormAction}>
										<input type="hidden" name="aId" value={p.aId} />
										<input type="hidden" name="bId" value={p.bId} />
										{person ? (
											<input type="hidden" name="person" value={person.id} />
										) : null}
										<ConfirmSubmit
											message="Stop suggesting these two? You can still merge them from a profile later."
											variant="outline"
										>
											Not the same person
										</ConfirmSubmit>
									</form>
								</div>
							</article>
						);
					})
				)}
			</section>
		</main>
	);
}
