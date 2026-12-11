// One registration (#1042) in the leader app (docs/07 § 56): who filled it
// in, when, the once-per-registration answers, and each person on it with
// their selection (changeable), status, price and answers. People who
// handle payments (docs/07 § 57) also see the money: lines, discounts,
// scholarships, payments recorded by hand, and the balance.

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
import {
	ApplyDiscountForm,
	RecordPaymentForm,
	ScholarshipForm,
} from "@/modules/registrations/components/money-forms";
import { PayPill, usd } from "@/modules/registrations/components/pay-pill";
import { getSubmissionForms } from "@/modules/registrations/extras-queries";
import { METHOD_LABEL } from "@/modules/registrations/ledger";
import {
	removeAdjustmentFormAction,
	setRegistrantAddOnsFormAction,
	voidPaymentFormAction,
} from "@/modules/registrations/money-actions";
import { getSubmissionMoney } from "@/modules/registrations/money-queries";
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
	const canPay = can(user, "registration.payments");
	const money = canPay ? await getSubmissionMoney(user, id, sid) : null;
	const forms = canEdit ? await getSubmissionForms(user, sid) : [];
	const lineOf = new Map(money?.lines.map((l) => [l.registrantId, l]) ?? []);
	const today = formatInCampusTz(
		new Date(),
		timezone,
		"inputDatetimeLocal",
	).slice(0, 10);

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
				{money ? (
					<p className="flex items-center gap-2 rounded-xl bg-muted px-3 py-1.5 font-semibold text-sm">
						Balance {usd(money.ledger.balanceCents)}
						<PayPill status={money.ledger.status} />
					</p>
				) : s.totalCents ? (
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
								<span className="text-right text-sm tabular-nums">
									{formatCost(x.priceCents)}
									{lineOf.get(x.id)?.addOns.map((a) => (
										<span
											key={a.id}
											className="block text-muted-foreground text-xs"
										>
											+ {a.name} {formatCost(a.priceCents)}
										</span>
									))}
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
							{money &&
							canEdit &&
							money.addOnChoices.length &&
							x.status !== "cancelled" ? (
								<details className="text-sm">
									<summary className="cursor-pointer text-hc-accent">
										Add-ons
									</summary>
									<form
										action={setRegistrantAddOnsFormAction}
										className="mt-2 flex flex-col gap-1.5"
									>
										<input type="hidden" name="registrantId" value={x.id} />
										<input type="hidden" name="registrationId" value={id} />
										{money.addOnChoices.map((a) => (
											<label key={a.id} className="flex items-center gap-2">
												<input
													type="checkbox"
													name="addOnIds"
													value={a.id}
													defaultChecked={lineOf
														.get(x.id)
														?.addOns.some((y) => y.id === a.id)}
													className="size-4 accent-[var(--color-hc-teal)]"
												/>
												{a.name}{" "}
												<span className="text-muted-foreground">
													{formatCost(a.priceCents)}
												</span>
											</label>
										))}
										<Button
											type="submit"
											variant="outline"
											size="sm"
											className="w-fit"
										>
											Save add-ons
										</Button>
									</form>
								</details>
							) : null}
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

			{forms.length ? (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
					<h3 className="font-bold font-heading">Forms signed</h3>
					<ul className="flex flex-col gap-2">
						{forms.map((f) => (
							<li key={f.id} className="rounded-2xl bg-muted/60 p-3 text-sm">
								<details>
									<summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2">
										<span className="font-medium">{f.title}</span>
										<span className="text-muted-foreground text-xs">
											Signed by{" "}
											<span className="font-serif italic">{f.signedName}</span>{" "}
											· {formatInCampusTz(f.signedAt, timezone, "datetime")}
										</span>
									</summary>
									<p className="mt-2 whitespace-pre-wrap text-muted-foreground">
										{f.body}
									</p>
								</details>
							</li>
						))}
					</ul>
				</section>
			) : null}

			{money ? (
				<section
					id="payments"
					className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4"
				>
					<h3 className="font-bold font-heading">Payments</h3>
					{money.scholarship.requested ? (
						<div className="rounded-2xl bg-hc-coral/15 p-3 text-sm">
							<p className="font-semibold">Asked for help paying</p>
							{money.scholarship.note ? (
								<p className="mt-1 whitespace-pre-wrap">
									{money.scholarship.note}
								</p>
							) : null}
						</div>
					) : null}
					<dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
						<dt className="text-muted-foreground">Attendees and add-ons</dt>
						<dd className="text-right tabular-nums">
							{usd(money.ledger.subtotalCents)}
						</dd>
						{money.adjustments.map((a) => (
							<div key={a.id} className="contents">
								<dt className="flex flex-wrap items-center gap-2 text-muted-foreground">
									{a.kind === "scholarship" ? "Scholarship" : a.label}
									<span className="text-xs">
										{a.byCode ? "by code" : ""}
										{a.note ? `${a.byCode ? " · " : ""}${a.note}` : ""}
									</span>
									<form action={removeAdjustmentFormAction}>
										<input type="hidden" name="id" value={a.id} />
										<input type="hidden" name="registrationId" value={id} />
										<button
											type="submit"
											className="text-destructive text-xs hover:underline"
										>
											Remove
										</button>
									</form>
								</dt>
								<dd className="text-right text-muted-foreground text-xs">
									{a.detail}
								</dd>
							</div>
						))}
						{money.ledger.discountCents ? (
							<>
								<dt className="text-muted-foreground">Discounts</dt>
								<dd className="text-right tabular-nums">
									−{usd(money.ledger.discountCents)}
								</dd>
							</>
						) : null}
						{money.ledger.scholarshipCents ? (
							<>
								<dt className="text-muted-foreground">Scholarships</dt>
								<dd className="text-right tabular-nums">
									−{usd(money.ledger.scholarshipCents)}
								</dd>
							</>
						) : null}
						<dt className="font-semibold">Total</dt>
						<dd className="text-right font-semibold tabular-nums">
							{usd(money.ledger.totalCents)}
						</dd>
						<dt className="text-muted-foreground">Paid</dt>
						<dd className="text-right tabular-nums">
							{usd(money.ledger.paidCents)}
						</dd>
						<dt className="font-bold">
							{money.ledger.balanceCents < 0 ? "Refund due" : "Balance"}
						</dt>
						<dd className="text-right font-bold tabular-nums">
							{usd(Math.abs(money.ledger.balanceCents))}
						</dd>
						{money.ledger.pendingCents ? (
							<>
								<dt className="text-muted-foreground text-xs">
									Waitlist (owed only if they get in)
								</dt>
								<dd className="text-right text-muted-foreground text-xs tabular-nums">
									{usd(money.ledger.pendingCents)}
								</dd>
							</>
						) : null}
					</dl>

					{money.payments.length ? (
						<ul className="flex flex-col divide-y divide-border rounded-2xl bg-muted/50 px-3 text-sm">
							{money.payments.map((pm) => (
								<li
									key={pm.id}
									className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${pm.voided ? "text-muted-foreground line-through" : ""}`}
								>
									<span className="min-w-0">
										<span className="font-medium">
											{pm.kind === "refund" ? "Refund" : "Payment"} ·{" "}
											{METHOD_LABEL[pm.method]}
											{pm.reference ? ` #${pm.reference}` : ""}
										</span>
										<span className="block text-muted-foreground text-xs">
											{formatInCampusTz(pm.receivedOn, "UTC", "date")}
											{pm.recordedBy ? ` · recorded by ${pm.recordedBy}` : ""}
											{pm.note ? ` · ${pm.note}` : ""}
											{pm.voided ? " · voided" : ""}
										</span>
									</span>
									<span className="flex items-center gap-2">
										<span className="tabular-nums">
											{pm.kind === "refund" ? "−" : ""}
											{usd(pm.amountCents)}
										</span>
										{!pm.voided ? (
											<form action={voidPaymentFormAction}>
												<input type="hidden" name="id" value={pm.id} />
												<input type="hidden" name="registrationId" value={id} />
												<button
													type="submit"
													className="text-destructive text-xs no-underline hover:underline"
												>
													Void
												</button>
											</form>
										) : null}
									</span>
								</li>
							))}
						</ul>
					) : null}

					<details open={money.ledger.balanceCents > 0}>
						<summary className="cursor-pointer font-medium text-hc-accent text-sm">
							Record a payment or refund
						</summary>
						<div className="mt-3">
							<RecordPaymentForm
								registrationId={id}
								submissionId={sid}
								balance={
									money.ledger.balanceCents > 0
										? (money.ledger.balanceCents / 100).toFixed(2)
										: ""
								}
								today={today}
							/>
						</div>
					</details>
					{money.discounts.length ? (
						<details>
							<summary className="cursor-pointer font-medium text-hc-accent text-sm">
								Apply a discount
							</summary>
							<div className="mt-3">
								<ApplyDiscountForm
									registrationId={id}
									submissionId={sid}
									discounts={money.discounts}
								/>
							</div>
						</details>
					) : null}
					<details
						open={money.scholarship.requested && !money.ledger.scholarshipCents}
					>
						<summary className="cursor-pointer font-medium text-hc-accent text-sm">
							Give a scholarship
						</summary>
						<div className="mt-3">
							<ScholarshipForm registrationId={id} submissionId={sid} />
						</div>
					</details>
				</section>
			) : null}
		</div>
	);
}
