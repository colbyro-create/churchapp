// Download the roster as a spreadsheet (docs/07 § 58). Needs
// registration.edit. Children's details are left out for leaders who can't
// see them; money columns only for people who handle payments. Every
// download is written to the audit log.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { DownloadRoster } from "@/modules/registrations/components/extras-forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Download · Registration" };

export default async function DownloadPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.edit")) notFound();
	const { id } = await params;
	const seeMinors = can(user, "people.read_minors");
	const seeMoney = can(user, "registration.payments");
	return (
		<div className="flex max-w-2xl flex-col gap-4 rounded-3xl border border-border bg-card p-5">
			<div>
				<h2 className="font-bold font-heading text-xl">Download spreadsheet</h2>
				<p className="text-muted-foreground text-sm">
					A file that opens in Excel, Numbers or Google Sheets: one row per
					person with their registration number, selection, add-ons, places,
					check-in time, answers, contact and who signed the forms
					{seeMoney ? ", plus each registration's total, paid and balance" : ""}
					.
				</p>
			</div>
			{!seeMinors ? (
				<p className="rounded-xl bg-muted p-3 text-sm">
					Children's names and answers are left out, as they are on screen for
					you.
				</p>
			) : null}
			<p className="text-muted-foreground text-xs">
				Downloads are recorded in the history log. Keep the file somewhere
				private and delete it when you're done.
			</p>
			<DownloadRoster registrationId={id} />
		</div>
	);
}
