// People → Merge (docs/07 § 46): two records side by side. Choose which
// details to keep, see what moves over, then merge. people.merge.

import { ArrowLeftRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { mergePeopleFormAction } from "@/modules/people-merge/actions";
import {
	FIELD_LABEL,
	MERGE_FIELDS,
	type MergeField,
} from "@/modules/people-merge/plan";
import {
	getMergePreview,
	type MergeSide,
} from "@/modules/people-merge/queries";

export const metadata: Metadata = { title: "Merge records" };
export const dynamic = "force-dynamic";

const day = (d: Date | null) =>
	d
		? d.toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "medium" })
		: null;

function fieldText(p: MergeSide, f: MergeField): string | null {
	switch (f) {
		case "name":
			return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ");
		case "nickname":
			return p.nickname;
		case "email":
			return p.email;
		case "phone":
			return p.phone;
		case "birthdate":
			return day(p.birthdate);
		case "gender":
			return p.gender;
		case "maritalStatus":
			return p.maritalStatus;
		case "anniversary":
			return day(p.anniversary);
		case "joinDate":
			return day(p.joinDate);
		case "membershipStatusId":
			return p.membershipStatus?.name ?? null;
		case "address":
			return (
				[
					p.addressLine1,
					p.addressLine2,
					[p.city, p.state].filter(Boolean).join(", "),
					p.postalCode,
				]
					.filter(Boolean)
					.join(" · ") || null
			);
		case "photo":
			return p.photoR2Key ? "Has a photo" : null;
	}
}

function attached(p: MergeSide): string {
	const c = p._count;
	const bits = [
		[c.groupMemberships, "group"],
		[c.registrations, "sign-up"],
		[c.servicePlanAssignments, "serving spot"],
		[c.notes, "note"],
		[c.tags, "tag"],
	]
		.filter(([n]) => Number(n) > 0)
		.map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`);
	return bits.length ? bits.join(", ") : "Nothing else attached";
}

function Head({ p, label }: { p: MergeSide; label: string }) {
	return (
		<div className="flex min-w-0 flex-col gap-0.5">
			<span className="font-bold text-[11px] text-muted-foreground uppercase tracking-wide">
				{label}
			</span>
			<Link
				href={`/people/${p.id}`}
				className="truncate font-bold font-heading hover:underline"
			>
				{p.name}
			</Link>
			<span className="text-muted-foreground text-xs">
				{p.user ? `Signs in as ${p.user.email}` : "No sign-in"} · Added{" "}
				{p.createdAt.toLocaleDateString("en-US")}
			</span>
			<span className="text-muted-foreground text-xs">
				{p.household ? `${p.household.name} · ` : ""}
				{attached(p)}
			</span>
		</div>
	);
}

export default async function MergePage({
	searchParams,
}: {
	searchParams: Promise<{ keep?: string; other?: string; msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "people.merge")) notFound();
	const { keep: keepId = "", other: otherId = "", msg } = await searchParams;
	const m = await getMergePreview(user, keepId, otherId);
	if (!m) notFound();
	const { keep, other } = m;
	const same = MERGE_FIELDS.filter(
		(f) => !m.differing.includes(f) && fieldText(keep, f),
	);

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-5">
			<Link
				href="/people/duplicates"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Duplicates
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Merge two records</h1>
				<p className="text-muted-foreground text-sm">
					Everything attached to the second record (groups, sign-ups, serving,
					notes, tags, family and sign-in) moves to the first, and the second
					record is hidden. Choose which details to keep.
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

			<section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5">
				<div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3">
					<Head p={keep} label="Keep" />
					<Link
						href={`/people/merge?keep=${other.id}&other=${keep.id}`}
						className="mt-4 flex items-center gap-1 rounded-xl border border-border px-2 py-1 text-xs hover:bg-accent"
						title="Keep the other record instead"
					>
						<ArrowLeftRight className="size-3.5" aria-hidden /> Swap
					</Link>
					<Head p={other} label="Merge into it, then hide" />
				</div>

				{m.blocked ? (
					<p
						role="alert"
						className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
					>
						Both records have their own sign-in account, so they can&apos;t be
						merged. If one account isn&apos;t needed, remove it under Account
						settings → Users, then come back.
					</p>
				) : (
					<form action={mergePeopleFormAction} className="flex flex-col gap-4">
						<input type="hidden" name="keepId" value={keep.id} />
						<input type="hidden" name="otherId" value={other.id} />
						{m.differing.length ? (
							<fieldset className="flex flex-col divide-y divide-border rounded-2xl border border-border">
								<legend className="sr-only">
									Choose which details to keep
								</legend>
								{m.differing.map((f) => {
									const a = fieldText(keep, f);
									const b = fieldText(other, f);
									return (
										<div
											key={f}
											className="grid gap-2 p-3 sm:grid-cols-[8rem_1fr_1fr] sm:items-center"
										>
											<span className="font-medium text-sm">
												{FIELD_LABEL[f]}
											</span>
											{(
												[
													["keep", a],
													["other", b],
												] as const
											).map(([side, text]) => (
												<label
													key={side}
													className="flex items-start gap-2 text-sm"
												>
													<input
														type="radio"
														name={`choice_${f}`}
														value={side}
														defaultChecked={m.defaults[f] === side}
														className="mt-0.5 size-4 accent-[#0197B2]"
													/>
													<span
														className={
															text ? "" : "text-muted-foreground italic"
														}
													>
														{text ?? "Empty"}
													</span>
												</label>
											))}
										</div>
									);
								})}
							</fieldset>
						) : (
							<p className="text-muted-foreground text-sm">
								The details on both records are the same.
							</p>
						)}
						{same.length ? (
							<p className="text-muted-foreground text-xs">
								Same on both: {same.map((f) => FIELD_LABEL[f]).join(", ")}.
							</p>
						) : null}
						<div className="flex flex-wrap items-center gap-3">
							<ConfirmSubmit
								message={`Merge ${other.name} into ${keep.name}? This can't be undone from the app.`}
								variant="destructive"
								size="default"
							>
								Merge records
							</ConfirmSubmit>
							<span className="text-muted-foreground text-xs">
								The hidden record&apos;s old details are kept in the history.
							</span>
						</div>
					</form>
				)}
			</section>
		</main>
	);
}
