// Facility requests inbox (docs/07 § 52): requests to use the building from
// the public form at /rent. Reviewers = facility.review (same as event
// approvers).

import { KeyRound, Link2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listFacilityRequests } from "@/modules/facility/queries";
import { describeWhen } from "@/modules/facility/rules";
import { CopyFormLink } from "./copy-link";

export const metadata: Metadata = { title: "Facility requests" };
export const dynamic = "force-dynamic";

const TABS = [
	{ key: "pending", label: "Waiting" },
	{ key: "approved", label: "Approved" },
	{ key: "declined", label: "Declined" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function FacilityRequestsPage({
	searchParams,
}: {
	searchParams: Promise<{ view?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "facility.review")) notFound();
	const { view: raw } = await searchParams;
	const view: Tab = raw === "approved" || raw === "declined" ? raw : "pending";
	const rows = await listFacilityRequests(user, view);

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/calendar"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Calendar
			</Link>
			<div className="flex flex-col gap-1">
				<h1 className="font-bold font-heading text-2xl">Facility requests</h1>
				<p className="text-muted-foreground text-sm">
					People asking to use the building. Approving one puts it on the
					calendar — private unless you choose public — and emails them.
				</p>
			</div>
			<div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3 text-sm">
				<Link2 className="size-4 text-muted-foreground" aria-hidden="true" />
				<span>The request form:</span>
				<CopyFormLink />
			</div>
			<nav aria-label="Status" className="flex gap-2">
				{TABS.map((t) => (
					<Link
						key={t.key}
						href={t.key === "pending" ? "?" : `?view=${t.key}`}
						aria-current={view === t.key ? "page" : undefined}
						className={`rounded-full border px-4 py-1.5 font-medium text-sm ${
							view === t.key
								? "border-primary bg-primary text-primary-foreground"
								: "border-border hover:bg-accent"
						}`}
					>
						{t.label}
					</Link>
				))}
			</nav>
			{rows.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-3xl border border-border bg-card p-8 text-center">
					<KeyRound className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-semibold">
						{view === "pending" ? "All caught up" : "Nothing here yet"}
					</p>
				</div>
			) : (
				<ul className="flex flex-col gap-3">
					{rows.map((r) => (
						<li key={r.id}>
							<Link
								href={`/calendar/requests/${r.id}`}
								className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-4 transition hover:bg-accent"
							>
								<span className="font-bold font-heading text-lg leading-tight">
									{r.eventName}
								</span>
								<span className="text-sm">{describeWhen(r)}</span>
								<span className="text-muted-foreground text-sm">
									{r.name}
									{r.organization ? ` · ${r.organization}` : ""}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
