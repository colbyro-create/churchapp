import { Lock, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	cancelRegistrantFormAction,
	confirmRegistrantFormAction,
} from "@/modules/registrations/actions";
import { AddPeopleForm } from "@/modules/registrations/components/add-people-form";
import {
	getRoster,
	type RosterRow,
	searchPeopleToAdd,
} from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Who's coming" };

export default async function RosterPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ q?: string; show?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.view")) notFound();
	const { id } = await params;
	const { q = "", show } = await searchParams;
	const r = await getRoster(user, id);
	if (!r) notFound();
	const { timezone } = await getChurchPlace();
	const canEdit = can(user, "registration.edit");
	const canLink = can(user, "people.read");
	const inIds = new Set(
		r.rows.filter((x) => x.status !== "cancelled").map((x) => x.personId),
	);
	const found = canEdit
		? (await searchPeopleToAdd(user, q)).filter((p) => !inIds.has(p.id))
		: [];
	const confirmed = r.rows.filter((x) => x.status === "confirmed");
	const waiting = r.rows.filter((x) => x.status === "waitlisted");
	const cancelled = r.rows.filter((x) => x.status === "cancelled");
	const back = `/registrations/${r.id}/roster`;

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-5">
			<Link
				href={`/registrations/${r.id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← Sign-up page
			</Link>
			<header className="flex flex-col gap-1">
				<h1 className="font-extrabold font-heading text-2xl">Who's coming</h1>
				<p className="text-muted-foreground text-sm">
					{r.eventName} · {formatInCampusTz(r.startsAt, timezone, "datetime")}
				</p>
				<p className="font-medium text-sm">
					{r.capacity === null
						? `${r.confirmed} signed up`
						: `${r.confirmed} of ${r.capacity} spots taken`}
					{r.waitlisted ? ` · ${r.waitlisted} waiting` : ""}
				</p>
			</header>

			<Group
				title="Confirmed"
				rows={confirmed}
				r={r}
				canEdit={canEdit}
				canLink={canLink}
				back={back}
				empty="Nobody yet."
			/>
			{waiting.length ? (
				<Group
					title="Waitlist"
					rows={waiting}
					r={r}
					canEdit={canEdit}
					canLink={canLink}
					back={back}
				/>
			) : null}
			{cancelled.length ? (
				show === "cancelled" ? (
					<Group
						title="Cancelled"
						rows={cancelled}
						r={r}
						canEdit={false}
						canLink={canLink}
						back={back}
					/>
				) : (
					<Link
						href={`${back}?show=cancelled`}
						className="text-muted-foreground text-sm hover:underline"
					>
						Show {cancelled.length} cancelled
					</Link>
				)
			) : null}

			{canEdit ? (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
					<h2 className="font-bold font-heading">Add people</h2>
					<form className="flex gap-2" action={back}>
						<label htmlFor="add-q" className="sr-only">
							Find someone
						</label>
						<Input
							id="add-q"
							name="q"
							defaultValue={q}
							placeholder="Find someone by name"
						/>
						<Button type="submit" variant="outline">
							<Search className="size-4" aria-hidden="true" /> Find
						</Button>
					</form>
					{q.trim().length >= 2 ? (
						found.length ? (
							<AddPeopleForm
								registrationId={r.id}
								people={found}
								hasCapacity={r.capacity !== null}
							/>
						) : (
							<p className="text-muted-foreground text-sm">
								Nobody new matches “{q}”.
							</p>
						)
					) : null}
				</section>
			) : null}
		</main>
	);
}

function Group(p: {
	title: string;
	rows: RosterRow[];
	r: { questions: { id: string; label: string }[]; showAnswers: boolean };
	canEdit: boolean;
	canLink: boolean;
	back: string;
	empty?: string;
}) {
	const qs = p.r.showAnswers ? p.r.questions : [];
	return (
		<section className="flex flex-col gap-2">
			<h2 className="font-bold font-heading">
				{p.title}{" "}
				<span className="font-normal text-muted-foreground">
					({p.rows.length})
				</span>
			</h2>
			{p.rows.length === 0 ? (
				<p className="text-muted-foreground text-sm">{p.empty}</p>
			) : (
				<ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{p.rows.map((x) => (
						<li key={x.id} className="flex flex-col gap-2 p-3 text-sm">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<span className="flex min-w-0 items-center gap-2">
									{x.position ? (
										<span className="rounded-full bg-hc-sun/40 px-2 py-0.5 font-semibold text-xs">
											#{x.position}
										</span>
									) : null}
									{x.hidden ? (
										<span className="flex items-center gap-1.5 text-muted-foreground">
											<Lock className="size-3.5" aria-hidden="true" />
											{x.name}
										</span>
									) : x.personId && p.canLink ? (
										<Link
											href={`/people/${x.personId}`}
											className="truncate font-medium hover:underline"
										>
											{x.name}
										</Link>
									) : (
										<span className="font-medium">{x.name}</span>
									)}
									{x.isChild && !x.hidden ? (
										<span className="text-muted-foreground text-xs">
											(child)
										</span>
									) : null}
								</span>
								{p.canEdit ? (
									<span className="flex gap-1.5">
										{x.status === "waitlisted" ? (
											<form action={confirmRegistrantFormAction}>
												<input type="hidden" name="id" value={x.id} />
												<Button type="submit" variant="outline">
													Let in
												</Button>
											</form>
										) : null}
										<form action={cancelRegistrantFormAction}>
											<input type="hidden" name="id" value={x.id} />
											<input type="hidden" name="back" value={p.back} />
											<Button
												type="submit"
												variant="ghost"
												className="text-destructive"
												aria-label={`Cancel ${x.name}`}
											>
												Cancel
											</Button>
										</form>
									</span>
								) : null}
							</div>
							<p className="text-muted-foreground text-xs">
								Signed up by {x.signedUpBy}
							</p>
							{qs.length && !x.hidden ? (
								<dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
									{qs.map((q) => (
										<div key={q.id} className="flex gap-1">
											<dt className="text-muted-foreground">
												{/[?:]$/.test(q.label) ? q.label : `${q.label}:`}
											</dt>
											<dd className="font-medium">{x.answers[q.id] ?? "—"}</dd>
										</div>
									))}
								</dl>
							) : null}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
