// Church emails (docs/07 § 67): emails sent to saved lists, and the
// automatic birthday / anniversary emails. Admin + staff.
import { Cake, Mail, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { emailEnabled } from "@/lib/email/send";
import { listListEmails } from "@/modules/church-email/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Email" };

const when = (d: Date) =>
	d.toLocaleString("en-US", {
		timeZone: "America/Chicago",
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});

export default async function EmailPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	const send = can(user, "email.send");
	const greetings = can(user, "email.greetings");
	if (!send && !greetings) notFound();
	const { msg, done } = await searchParams;
	const sent = send ? await listListEmails(user) : [];

	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-5">
			<Link
				href="/people"
				className="text-muted-foreground text-sm hover:underline"
			>
				← People
			</Link>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="font-bold font-heading text-2xl">Email</h1>
					<p className="text-muted-foreground text-sm">
						Email everyone on a saved list, and send automatic birthday and
						anniversary emails. Children never get these emails.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					{greetings ? (
						<Button asChild variant="outline">
							<Link href="/people/email/greetings">
								<Cake className="size-4" aria-hidden /> Birthdays &amp;
								anniversaries
							</Link>
						</Button>
					) : null}
					{send ? (
						<Button asChild>
							<Link href="/people/email/new">
								<Plus className="size-4" aria-hidden /> New email
							</Link>
						</Button>
					) : null}
				</div>
			</div>
			{!emailEnabled() ? (
				<p className="rounded-2xl border border-hc-sun/60 bg-hc-sun/15 p-3 text-sm">
					Email isn't switched on yet. Once the Resend key is added in Vercel,
					emails go out from info@heartcitychurch.net.
				</p>
			) : null}
			<Msg msg={msg} />
			<Done msg={done} />

			{send ? (
				<section className="overflow-hidden rounded-3xl border border-border bg-card">
					<div className="border-border border-b px-4 py-3 font-bold font-heading text-lg">
						Sent emails
					</div>
					{sent.length === 0 ? (
						<div className="flex flex-col items-center gap-2 p-8 text-center text-muted-foreground text-sm">
							<Mail className="size-6" aria-hidden />
							Nothing sent yet. Tap New email, pick a saved list, and write your
							message.
						</div>
					) : (
						<ul className="divide-y divide-border">
							{sent.map((e) => (
								<li key={e.id}>
									<Link
										href={`/people/email/${e.id}`}
										className="flex flex-col gap-0.5 px-4 py-3 hover:bg-muted/50 sm:flex-row sm:items-center sm:gap-4"
									>
										<span className="min-w-0 flex-1">
											<span className="block truncate font-medium">
												{e.subject}
											</span>
											<span className="block truncate text-muted-foreground text-xs">
												To “{e.listName}” · {e.sentBy} · {when(e.createdAt)}
											</span>
										</span>
										<span className="shrink-0 text-muted-foreground text-xs">
											{e.finished
												? `${e.sent} sent${e.failed ? ` · ${e.failed} didn't go` : ""}`
												: `Sending… ${e.sent} of ${e.sent + e.failed + e.pending}`}
										</span>
									</Link>
								</li>
							))}
						</ul>
					)}
				</section>
			) : null}
		</main>
	);
}
