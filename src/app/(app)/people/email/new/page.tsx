// Write an email to a saved list (docs/07 § 67): pick the list, see who it
// reaches, write, test, send.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { emailEnabled } from "@/lib/email/send";
import { ComposeForm } from "@/modules/church-email/components/compose-form";
import {
	getListAudience,
	listEmailLists,
} from "@/modules/church-email/queries";
import { MAX_RECIPIENTS, skippedText } from "@/modules/church-email/rules";
import { fieldCls } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "New email" };

export default async function NewEmailPage({
	searchParams,
}: {
	searchParams: Promise<{ list?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "email.send") || !can(user, "lists.read")) notFound();
	const { list } = await searchParams;
	const lists = await listEmailLists(user);
	const picked = lists.find((l) => l.id === list);
	const audience = picked ? await getListAudience(user, picked.id) : null;

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/people/email"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Email
			</Link>
			<h1 className="font-bold font-heading text-2xl">New email</h1>

			<form
				action="/people/email/new"
				className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4"
			>
				<label htmlFor="list" className="font-medium text-sm">
					1. Who gets it — pick a saved list
				</label>
				{lists.length === 0 ? (
					<p className="text-muted-foreground text-sm">
						No saved lists yet.{" "}
						<Link href="/people/lists/new" className="text-hc-accent underline">
							Make a list
						</Link>{" "}
						first (for example, everyone with the Serve Team status).
					</p>
				) : (
					<div className="flex gap-2">
						<select
							id="list"
							name="list"
							defaultValue={picked?.id ?? ""}
							required
							className={fieldCls}
						>
							<option value="" disabled>
								Pick a list…
							</option>
							{lists.map((l) => (
								<option key={l.id} value={l.id}>
									{l.name}
								</option>
							))}
						</select>
						<Button type="submit" variant="outline">
							{picked ? "Change" : "Next"}
						</Button>
					</div>
				)}
				{audience ? (
					<div className="mt-1 rounded-xl bg-muted p-3 text-sm">
						<p className="font-medium">
							{audience.recipients.length}{" "}
							{audience.recipients.length === 1
								? "email address"
								: "email addresses"}{" "}
							on “{audience.listName}”
						</p>
						<p className="text-muted-foreground">
							People sharing an email get one email. {skippedText(audience)}
						</p>
						<Link
							href={`/people/lists/${audience.listId}`}
							className="text-hc-accent text-xs underline"
						>
							See who's on this list
						</Link>
					</div>
				) : null}
			</form>

			{audience?.tooMany ? (
				<p className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm">
					This list has more than {MAX_RECIPIENTS} email addresses. Split it
					into smaller lists to email it.
				</p>
			) : audience && audience.recipients.length === 0 ? (
				<p className="rounded-xl bg-muted p-3 text-sm">
					No one on this list can get an email. Pick another list.
				</p>
			) : audience ? (
				<>
					<h2 className="font-medium text-sm">2. Write your message</h2>
					{!emailEnabled() ? (
						<p className="rounded-2xl border border-hc-sun/60 bg-hc-sun/15 p-3 text-sm">
							Email isn't switched on yet, so this can't send until the Resend
							key is added in Vercel.
						</p>
					) : null}
					<ComposeForm
						listId={audience.listId}
						listName={audience.listName}
						count={audience.recipients.length}
					/>
				</>
			) : null}
		</main>
	);
}
