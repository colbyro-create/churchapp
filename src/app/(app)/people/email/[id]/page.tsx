// One sent list email (docs/07 § 67): the message and who it went to.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getListEmail } from "@/modules/church-email/queries";
import { skippedText } from "@/modules/church-email/rules";
import { Done } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sent email" };

const STATUS = {
	sent: { label: "Sent", cls: "text-emerald-700 dark:text-emerald-300" },
	pending: { label: "Waiting", cls: "text-muted-foreground" },
	failed: { label: "Didn't go", cls: "text-destructive" },
} as const;

export default async function SentEmailPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "email.send")) notFound();
	const [{ id }, { done }] = await Promise.all([params, searchParams]);
	const e = await getListEmail(user, id);
	if (!e) notFound();
	const total = e.sent + e.failed + e.pending;

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-5">
			<Link
				href="/people/email"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Email
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">{e.subject}</h1>
				<p className="text-muted-foreground text-sm">
					To “{e.listName}” · sent by {e.sentBy} ·{" "}
					{e.createdAt.toLocaleString("en-US", {
						timeZone: "America/Chicago",
						dateStyle: "medium",
						timeStyle: "short",
					})}
				</p>
			</div>
			<Done msg={done} />
			<div className="grid grid-cols-3 gap-2 text-center">
				{[
					["Sent", e.sent],
					["Waiting", e.pending],
					["Didn't go", e.failed],
				].map(([label, n]) => (
					<div
						key={label}
						className="rounded-2xl border border-border bg-card p-3"
					>
						<div className="font-bold font-heading text-2xl tabular-nums">
							{n}
						</div>
						<div className="text-muted-foreground text-xs">{label}</div>
					</div>
				))}
			</div>
			{e.pending ? (
				<p className="text-muted-foreground text-sm">
					Still sending {e.pending} of {total} — refresh in a minute.
				</p>
			) : null}
			{skippedText(e) ? (
				<p className="text-muted-foreground text-sm">{skippedText(e)}</p>
			) : null}
			<section className="rounded-2xl border border-border bg-card p-4">
				<h2 className="mb-2 font-semibold text-sm">Message</h2>
				<p className="whitespace-pre-wrap text-sm">{e.body}</p>
			</section>
			<section className="overflow-hidden rounded-2xl border border-border bg-card">
				<h2 className="border-border border-b px-4 py-3 font-semibold text-sm">
					{total} {total === 1 ? "address" : "addresses"}
				</h2>
				<ul className="divide-y divide-border text-sm">
					{e.recipients.map((r) => (
						<li key={r.id} className="flex items-center gap-3 px-4 py-2">
							<span className="min-w-0 flex-1">
								{r.personId ? (
									<Link
										href={`/people/${r.personId}`}
										className="font-medium hover:underline"
									>
										{r.names}
									</Link>
								) : (
									<span className="font-medium">{r.names}</span>
								)}
								<span className="block truncate text-muted-foreground text-xs">
									{r.email}
								</span>
							</span>
							<span className={`text-xs ${STATUS[r.status].cls}`}>
								{STATUS[r.status].label}
							</span>
						</li>
					))}
				</ul>
			</section>
		</main>
	);
}
