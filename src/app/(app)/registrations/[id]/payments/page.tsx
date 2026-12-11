// Payments tab (docs/07 § 57): what's expected, collected and still owed,
// then every registration with its total, paid and balance. Filters on the
// left (Unpaid, Partly paid, Paid, Refund due, Asked for help). Payments are
// recorded by hand on each registration's page. registration.payments only.

import { HandHeart, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { PayPill, usd } from "@/modules/registrations/components/pay-pill";
import {
	getPaymentsOverview,
	type PaymentsFilter,
} from "@/modules/registrations/money-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payments · Registration" };

const FILTERS: { key: PaymentsFilter; label: string }[] = [
	{ key: "all", label: "All" },
	{ key: "unpaid", label: "Unpaid" },
	{ key: "partial", label: "Partly paid" },
	{ key: "paid", label: "Paid" },
	{ key: "overpaid", label: "Refund due" },
	{ key: "free", label: "Free" },
	{ key: "help", label: "Asked for help" },
];

export default async function PaymentsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ f?: string; q?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.payments")) notFound();
	const { id } = await params;
	const sp = await searchParams;
	const filter = FILTERS.find((x) => x.key === sp.f)?.key ?? "all";
	const q = (sp.q ?? "").trim();
	const [o, { timezone }] = await Promise.all([
		getPaymentsOverview(user, id, { filter, q }),
		getChurchPlace(),
	]);
	const base = `/registrations/${id}/payments`;
	const cards = [
		{ label: "Expected", value: o.totals.expectedCents },
		{ label: "Collected", value: o.totals.collectedCents },
		{ label: "Still owed", value: o.totals.outstandingCents },
		{
			label: "Discounts & scholarships",
			value: o.totals.discountCents + o.totals.scholarshipCents,
		},
	];

	return (
		<div className="flex flex-col gap-5">
			<dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{cards.map((c) => (
					<div
						key={c.label}
						className="rounded-3xl border border-border bg-card p-4"
					>
						<dt className="text-muted-foreground text-sm">{c.label}</dt>
						<dd className="font-bold font-heading text-2xl tabular-nums">
							{usd(c.value)}
						</dd>
					</div>
				))}
			</dl>

			<div className="flex flex-col gap-5 md:flex-row md:items-start">
				<nav aria-label="Filter" className="md:w-48 md:shrink-0">
					<ul className="-mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-col md:px-0">
						{FILTERS.filter(
							(x) => x.key === "all" || x.key === filter || o.counts[x.key],
						).map((x) => {
							const on = x.key === filter;
							return (
								<li key={x.key}>
									<Link
										href={x.key === "all" ? base : `${base}?f=${x.key}`}
										aria-current={on ? "page" : undefined}
										className={`flex shrink-0 items-center justify-between gap-4 rounded-xl px-3 py-2 text-sm ${
											on
												? "bg-hc-teal/15 font-semibold text-hc-teal-dark dark:text-hc-teal"
												: "hover:bg-accent"
										}`}
									>
										{x.label}
										<span className="tabular-nums">{o.counts[x.key]}</span>
									</Link>
								</li>
							);
						})}
					</ul>
				</nav>

				<section className="min-w-0 flex-1 rounded-3xl border border-border bg-card">
					<form action={base} className="border-border border-b p-3">
						{filter !== "all" ? (
							<input type="hidden" name="f" value={filter} />
						) : null}
						<label className="flex items-center gap-2 rounded-xl border border-border px-3 py-1.5">
							<Search className="size-4 text-muted-foreground" aria-hidden />
							<input
								name="q"
								defaultValue={q}
								placeholder="Search by name or #"
								aria-label="Search by name or number"
								className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
							/>
						</label>
					</form>
					<h2 className="border-border border-b px-4 py-3 font-bold font-heading text-lg">
						{o.rows.length}{" "}
						{o.rows.length === 1 ? "registration" : "registrations"}
					</h2>
					{o.rows.length ? (
						<div className="overflow-x-auto">
							<table className="w-full text-sm">
								<thead>
									<tr className="border-border border-b text-left text-muted-foreground text-xs uppercase tracking-wider">
										<th className="px-4 py-2 font-semibold">#</th>
										<th className="px-2 py-2 font-semibold">Contact</th>
										<th className="hidden px-2 py-2 font-semibold sm:table-cell">
											Submitted
										</th>
										<th className="px-2 py-2 text-right font-semibold">
											Total
										</th>
										<th className="hidden px-2 py-2 text-right font-semibold sm:table-cell">
											Paid
										</th>
										<th className="px-2 py-2 text-right font-semibold">
											Balance
										</th>
										<th className="px-4 py-2 font-semibold">Status</th>
									</tr>
								</thead>
								<tbody>
									{o.rows.map((r) => (
										<tr
											key={r.submissionId}
											className="border-border border-b last:border-0"
										>
											<td className="px-4 py-3">
												<Link
													href={`/registrations/${id}/submissions/${r.submissionId}`}
													className="font-semibold text-hc-accent hover:underline"
												>
													#{r.number}
												</Link>
											</td>
											<td className="px-2 py-3">
												<span className="flex items-center gap-1.5">
													{r.contact}
													{r.scholarshipRequested ? (
														<HandHeart
															className="size-4 text-hc-coral"
															aria-label="Asked for help paying"
														/>
													) : null}
												</span>
												<span className="block text-muted-foreground text-xs">
													{r.people} {r.people === 1 ? "person" : "people"}
												</span>
											</td>
											<td className="hidden px-2 py-3 text-muted-foreground sm:table-cell">
												{formatInCampusTz(r.createdAt, timezone, "date")}
											</td>
											<td className="px-2 py-3 text-right tabular-nums">
												{usd(r.ledger.totalCents)}
											</td>
											<td className="hidden px-2 py-3 text-right tabular-nums sm:table-cell">
												{usd(r.ledger.paidCents)}
											</td>
											<td className="px-2 py-3 text-right font-semibold tabular-nums">
												{usd(r.ledger.balanceCents)}
											</td>
											<td className="px-4 py-3">
												<PayPill status={r.ledger.status} />
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : (
						<p className="p-4 text-muted-foreground text-sm">
							{q || filter !== "all"
								? "Nothing matches."
								: "No registrations yet."}
						</p>
					)}
				</section>
			</div>
		</div>
	);
}
