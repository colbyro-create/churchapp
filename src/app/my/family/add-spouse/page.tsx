// Add spouse (docs/07 § 120). First question: do they have an account?
//   • Yes → type their first name. Only grown-ups who already have an
//     account show, as first name + last initial. Add sends them a request;
//     they join once they tap Accept.
//   • No → the invite link / QR (docs/07 § 119).

import {
	HeartHandshake,
	Search,
	Send,
	UserCheck,
	UserPlus,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import { Notices } from "@/modules/congregation/components/notices";
import { getMyFamily } from "@/modules/congregation/queries";
import { _findAdultsWithAccounts } from "@/modules/households/family-find";
import { sendFamilyRequestFormAction } from "@/modules/households/family-self-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add spouse" };

const choice =
	"hc-card flex min-h-24 items-center gap-4 p-5 text-left transition hover:bg-accent";

export default async function AddSpousePage({
	searchParams,
}: {
	searchParams: Promise<{
		has?: string;
		q?: string;
		role?: string;
		msg?: string;
	}>;
}) {
	const sp = await searchParams;
	const user = await getCurrentUser();
	const family = await getMyFamily(user);
	if (!family) {
		return (
			<NoRecordNotice back="/my/family/add-spouse">
				Set up your profile, then you can add your family.
			</NoRecordNotice>
		);
	}
	if (!family.canAddChild || !can(user, "household.find")) notFound();

	const role = sp.role === "adult" ? "adult" : "spouse";
	const who = role === "spouse" ? "your spouse" : "this grown-up";
	const title = role === "spouse" ? "Add your spouse" : "Add another grown-up";
	const q = (sp.q ?? "").slice(0, 100);
	const found =
		sp.has === "yes" && q ? await _findAdultsWithAccounts(user, { q }) : null;

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<div>
				<BackLink
					href={sp.has ? `/my/family/add-spouse?role=${role}` : "/my/family"}
				>
					{sp.has ? "Back" : "Family"}
				</BackLink>
				<h1 className="mt-3 font-extrabold font-heading text-3xl tracking-tight">
					{title}
				</h1>
			</div>
			<Notices msg={sp.msg} />

			{sp.has !== "yes" ? (
				<section className="flex flex-col gap-3">
					<p className="text-lg">
						Does {who} already have an account in the Heart City app?
					</p>
					<Link
						href={`/my/family/add-spouse?has=yes&role=${role}`}
						className={choice}
					>
						<span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-hc-teal-dark text-white dark:bg-hc-teal dark:text-hc-deep">
							<UserCheck className="size-6" aria-hidden="true" />
						</span>
						<span>
							<span className="block font-bold font-heading text-lg">
								Yes, they have an account
							</span>
							<span className="block text-muted-foreground">
								Find them by name and send a request.
							</span>
						</span>
					</Link>
					<Link href={`/my/family/invite?role=${role}`} className={choice}>
						<span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-hc-coral text-white">
							<HeartHandshake className="size-6" aria-hidden="true" />
						</span>
						<span>
							<span className="block font-bold font-heading text-lg">
								No, not yet
							</span>
							<span className="block text-muted-foreground">
								Get a link or QR code they can use to sign up and join.
							</span>
						</span>
					</Link>
					{role === "spouse" ? (
						<Link
							href="/my/family/add-spouse?role=adult"
							className="text-hc-accent text-sm hover:underline"
						>
							Adding a grown-up who isn&rsquo;t your spouse? Tap here.
						</Link>
					) : null}
				</section>
			) : (
				<section className="flex flex-col gap-4">
					<form method="get" className="hc-card flex flex-col gap-3 p-5">
						<input type="hidden" name="has" value="yes" />
						<input type="hidden" name="role" value={role} />
						<label htmlFor="q" className="font-semibold">
							Their first name
						</label>
						<div className="flex gap-2">
							<Input
								id="q"
								name="q"
								defaultValue={q}
								placeholder="e.g. Lauren"
								autoComplete="off"
								autoFocus
								minLength={3}
								maxLength={100}
								className="flex-1"
							/>
							<Button type="submit">
								<Search className="size-5" aria-hidden="true" /> Search
							</Button>
						</div>
						<p className="text-muted-foreground text-sm">
							Only people who already have an account show up, by first name and
							last initial. Add their last name to narrow it down.
						</p>
					</form>

					{found?.status === "short" ? (
						<p className="hc-card p-4">
							Type at least 3 letters of their first name.
						</p>
					) : null}
					{found?.status === "limited" ? (
						<p className="hc-card p-4">
							That&rsquo;s a lot of searches. Please wait a bit and try again,
							or send them an invite link instead.
						</p>
					) : null}
					{found?.status === "ok" && found.results.length > 0 ? (
						<ul className="flex flex-col gap-2">
							{found.results.map((r) => (
								<li
									key={r.personId}
									className="hc-card flex items-center justify-between gap-3 p-4"
								>
									<span className="flex min-w-0 items-center gap-3">
										<span
											aria-hidden="true"
											className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-teal/15 font-bold text-hc-accent"
										>
											{r.label.charAt(0)}
										</span>
										<span className="truncate font-semibold text-lg">
											{r.label}
										</span>
									</span>
									{r.pending ? (
										<span className="text-muted-foreground text-sm">Asked</span>
									) : (
										<form action={sendFamilyRequestFormAction}>
											<input type="hidden" name="personId" value={r.personId} />
											<input type="hidden" name="role" value={role} />
											<input type="hidden" name="q" value={q} />
											<Button type="submit">
												<UserPlus className="size-5" aria-hidden="true" /> Add
											</Button>
										</form>
									)}
								</li>
							))}
						</ul>
					) : null}
					{found?.status === "ok" && found.results.length === 0 ? (
						<div className="hc-card flex flex-col gap-3 p-4">
							<p>
								No one with an account matches &ldquo;{q}&rdquo;. If they
								haven&rsquo;t signed up yet, send them an invite instead.
							</p>
							<Button asChild variant="outline">
								<Link href={`/my/family/invite?role=${role}`}>
									<Send className="size-5" aria-hidden="true" /> Send an invite
									link
								</Link>
							</Button>
						</div>
					) : null}

					<p className="text-muted-foreground text-sm">
						When you tap <b>Add</b>, they get a request in their app. They join
						your family once they tap <b>Accept</b>.
					</p>
				</section>
			)}
		</main>
	);
}
