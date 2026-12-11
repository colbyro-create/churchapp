// One registration (#1042) in the leader app (docs/07 § 56): who filled it
// in, when, the once-per-registration answers, and each person on it with
// their selection (changeable), status, price and answers.

import { Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	cancelRegistrantFormAction,
	changeRegistrantSelectionFormAction,
	confirmRegistrantFormAction,
} from "@/modules/registrations/actions";
import { getSubmission } from "@/modules/registrations/queries";
import { formatCost } from "@/modules/registrations/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Registration" };

const STATUS = {
	confirmed: {
		label: "Active",
		cls: "bg-hc-teal/15 text-hc-teal-dark dark:text-hc-teal",
	},
	waitlisted: { label: "Waitlist", cls: "bg-hc-sun/40" },
	cancelled: { label: "Cancelled", cls: "bg-muted text-muted-foreground" },
} as const;

export default async function SubmissionPage({
	params,
}: {
	params: Promise<{ id: string; sid: string }>;
}) {
	const user = await getCurrentUser();
	const { id, sid } = await params;
	const got = await getSubmission(user, id, sid);
	if (!got) notFound();
	const { s, roster } = got;
	const { timezone } = await getChurchPlace();
	const canEdit = can(user, "registration.edit");
	const canLink = can(user, "people.read");
	const here = `/registrations/${id}/submissions/${sid}`;
	const types = roster.selections.filter((t) => t.id !== "");

	return (
		<div className="flex w-full max-w-3xl flex-col gap-4">
			<Link
				href={`/registrations/${id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← All registrations
			</Link>
			<header className="flex flex-wrap items-end justify-between gap-2">
				<div>
					<h2 className="font-extrabold font-heading text-2xl">
						Registration #{s.number}
					</h2>
					<p className="text-muted-foreground text-sm">
						Submitted {formatInCampusTz(s.createdAt, timezone, "datetime")} · by{" "}
						{s.signedUpBy}
					</p>
				</div>
				{s.totalCents ? (
					<p className="rounded-xl bg-muted px-3 py-1.5 font-semibold text-sm">
						Total {formatCost(s.totalCents)}
					</p>
				) : null}
			</header>

			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Contact</h3>
				{s.contact ? (
					<p className="text-sm">
						{s.contact.personId && canLink ? (
							<Link
								href={`/people/${s.contact.personId}`}
								className="font-medium hover:underline"
							>
								{s.contact.name}
							</Link>
						) : (
							<span className="font-medium">{s.contact.name}</span>
						)}
						{s.contact.email ? (
							<>
								{" · "}
								<a
									href={`mailto:${s.contact.email}`}
									className="text-hc-accent hover:underline"
								>
									{s.contact.email}
								</a>
							</>
						) : null}
					</p>
				) : (
					<p className="text-muted-foreground text-sm">Not recorded.</p>
				)}
				{s.registrationAnswers.length ? (
					<dl className="mt-1 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
						{s.registrationAnswers.map((a) => (
							<div key={a.label} className="flex flex-col">
								<dt className="text-muted-foreground text-xs">{a.label}</dt>
								<dd className="font-medium">{a.value}</dd>
							</div>
						))}
					</dl>
				) : null}
			</section>

			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">
					Attendees{" "}
					<span className="font-normal text-muted-foreground">
						({s.people.length})
					</span>
				</h3>
				<ul className="flex flex-col divide-y divide-border">
					{s.people.map((x) => (
						<li
							key={x.id}
							className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
						>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<span className="flex min-w-0 items-center gap-2">
									{x.hidden ? (
										<span className="flex items-center gap-1.5 text-muted-foreground">
											<Lock className="size-3.5" aria-hidden /> {x.name}
										</span>
									) : x.personId && canLink ? (
										<Link
											href={`/people/${x.personId}`}
											className="font-medium hover:underline"
										>
											{x.name}
										</Link>
									) : (
										<span className="font-medium">{x.name}</span>
									)}
									<span
										className={`rounded-full px-2.5 py-0.5 font-semibold text-xs ${STATUS[x.status].cls}`}
									>
										{STATUS[x.status].label}
										{x.position ? ` · #${x.position} in line` : ""}
									</span>
								</span>
								<span className="text-sm tabular-nums">
									{formatCost(x.priceCents)}
								</span>
							</div>
							<div className="flex flex-wrap items-center gap-2">
								{canEdit && types.length && x.status !== "cancelled" ? (
									<form
										action={changeRegistrantSelectionFormAction}
										className="flex items-center gap-2"
									>
										<input type="hidden" name="id" value={x.id} />
										<input type="hidden" name="back" value={here} />
										<label className="sr-only" htmlFor={`sel-${x.id}`}>
											Selection for {x.name}
										</label>
										<select
											id={`sel-${x.id}`}
											name="selectionTypeId"
											defaultValue={x.selectionTypeId ?? ""}
											className="h-9 rounded-xl border border-input bg-transparent px-2 text-sm"
										>
											{x.selectionTypeId === null ? (
												<option value="">Standard</option>
											) : null}
											{types.map((t) => (
												<option key={t.id} value={t.id}>
													{t.name}
												</option>
											))}
										</select>
										<Button type="submit" variant="outline" size="sm">
											Change
										</Button>
									</form>
								) : (
									<span className="text-muted-foreground text-sm">
										{x.selection}
									</span>
								)}
								{canEdit && x.status === "waitlisted" ? (
									<form action={confirmRegistrantFormAction}>
										<input type="hidden" name="id" value={x.id} />
										<input type="hidden" name="back" value={here} />
										<Button type="submit" variant="outline" size="sm">
											Let in now
										</Button>
									</form>
								) : null}
								{canEdit && x.status !== "cancelled" ? (
									<form action={cancelRegistrantFormAction}>
										<input type="hidden" name="id" value={x.id} />
										<input type="hidden" name="back" value={here} />
										<Button
											type="submit"
											variant="ghost"
											size="sm"
											className="text-destructive"
										>
											Cancel
										</Button>
									</form>
								) : null}
							</div>
							{roster.showAnswers && roster.questions.length && !x.hidden ? (
								<dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
									{roster.questions.map((q) => (
										<div key={q.id} className="flex flex-col">
											<dt className="text-muted-foreground text-xs">
												{q.label}
											</dt>
											<dd className="font-medium">{x.answers[q.id] ?? "—"}</dd>
										</div>
									))}
								</dl>
							) : null}
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}
