// People → Family requests (docs/07 § 119): when "Family changes need staff
// OK" is on, members' joins and new children wait here. Admin + staff
// (household.requests). The switch lives at the top of this page.

import { Baby, HeartHandshake } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getFamilyApproval } from "@/modules/households/family-self";
import {
	decideFamilyRequestFormAction,
	setFamilyApprovalFormAction,
} from "@/modules/households/family-self-actions";
import { listFamilyRequests } from "@/modules/households/family-self-queries";

export const metadata: Metadata = { title: "Family requests" };
export const dynamic = "force-dynamic";

export default async function FamilyRequestsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; saved?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "household.requests")) notFound();
	const sp = await searchParams;
	const [on, requests] = await Promise.all([
		getFamilyApproval(),
		listFamilyRequests(user),
	]);

	return (
		<div className="flex flex-col gap-6">
			<header>
				<h1 className="font-bold font-heading text-3xl tracking-tight">
					Family requests
				</h1>
				<p className="text-lg text-muted-foreground">
					People add their own children and invite their spouse from the members
					app. Choose whether those changes need a staff OK first.
				</p>
			</header>

			{sp.msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive"
				>
					{sp.msg}
				</p>
			) : null}

			<form
				action={setFamilyApprovalFormAction}
				className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
			>
				<label htmlFor="fam-approval" className="flex items-start gap-3">
					<input
						id="fam-approval"
						type="checkbox"
						name="on"
						defaultChecked={on}
						className="mt-1 size-6 accent-hc-teal-dark"
					/>
					<span>
						<span className="block font-semibold text-lg">
							Family changes need staff OK
						</span>
						<span className="text-muted-foreground">
							Off: a new child or a grown-up joining from an invite goes
							straight in. On: they wait here until you approve. Staff changes
							never wait.
						</span>
					</span>
				</label>
				<div className="flex items-center gap-3">
					<Button type="submit">Save</Button>
					{sp.saved ? (
						<span role="status" className="text-muted-foreground">
							Saved.
						</span>
					) : null}
				</div>
			</form>

			<section className="flex flex-col gap-3">
				<h2 className="font-bold font-heading text-xl">
					Waiting ({requests.length})
				</h2>
				{requests.length === 0 ? (
					<p className="text-muted-foreground">Nothing waiting.</p>
				) : (
					<ul className="flex flex-col gap-3">
						{requests.map((r) => (
							<li
								key={r.id}
								className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4"
							>
								<div className="flex min-w-0 items-center gap-3">
									<span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-hc-sand text-hc-deep">
										{r.kind === "child" ? (
											<Baby className="size-6" aria-hidden="true" />
										) : (
											<HeartHandshake className="size-6" aria-hidden="true" />
										)}
									</span>
									<div className="min-w-0">
										<p className="font-semibold text-lg">
											{r.kind === "child"
												? `Add child ${r.who}`
												: `${r.who} joins as ${r.role === "spouse" ? "spouse" : "an adult"}`}
										</p>
										<p className="text-muted-foreground">
											<Link
												href={`/households/${r.householdId}`}
												className="underline"
											>
												{r.householdName}
											</Link>
											{" · asked by "}
											{r.requestedBy}
											{" · "}
											{r.createdAt.toLocaleDateString("en-US", {
												month: "short",
												day: "numeric",
												timeZone: "America/Chicago",
											})}
											{r.childBirthdate ? ` · born ${r.childBirthdate}` : ""}
										</p>
									</div>
								</div>
								<form
									action={decideFamilyRequestFormAction}
									className="flex gap-2"
								>
									<input type="hidden" name="id" value={r.id} />
									<Button type="submit" name="decision" value="approve">
										Approve
									</Button>
									<Button
										type="submit"
										name="decision"
										value="decline"
										variant="outline"
									>
										Decline
									</Button>
								</form>
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	);
}
