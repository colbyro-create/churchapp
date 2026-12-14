// Automations tab (docs/07 § 58): tag people who register, tell staff about
// new registrations, and see reminders and emails sent. Needs
// registration.manage (changing the tag also needs tags.apply).

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { AutomationsForm } from "@/modules/registrations/components/extras-forms";
import { getAutomations } from "@/modules/registrations/extras-queries";
import { AUDIENCE_LABEL } from "@/modules/registrations/extras-rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Automations · Registration" };

export default async function AutomationsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.manage")) notFound();
	const { id } = await params;
	const [a, { timezone }] = await Promise.all([
		getAutomations(user, id),
		getChurchPlace(),
	]);
	if (!a) notFound();
	return (
		<div className="flex w-full flex-col gap-5">
			<div>
				<h3 className="font-bold font-heading text-lg">Automations</h3>
				<p className="text-muted-foreground text-sm">
					Things that happen on their own when people register.
				</p>
			</div>
			<AutomationsForm
				registrationId={id}
				confirmTagId={a.confirmTagId ?? ""}
				alertEmails={a.alertEmails}
				tags={a.tags}
				canTag={a.canTag}
			/>
			{a.confirmTagName ? (
				<p className="-mt-2 text-muted-foreground text-sm">
					{a.tagged} {a.tagged === 1 ? "person has" : "people have"} the{" "}
					{a.confirmTagName} tag from this registration.
				</p>
			) : null}
			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Reminder emails</h3>
				<p className="text-muted-foreground text-sm">
					{a.reminders
						? `${a.reminders} reminder${a.reminders === 1 ? "" : "s"} set.`
						: "No reminders yet."}{" "}
					<Link
						href={`/registrations/${id}/configuration/reminders`}
						className="text-hc-accent hover:underline"
					>
						{a.reminders ? "Change reminders" : "Add a reminder"}
					</Link>
				</p>
			</section>
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<div className="flex flex-wrap items-baseline justify-between gap-2">
					<h3 className="font-bold font-heading">Emails sent</h3>
					<Link href={`/registrations/${id}/email`} className={`${pillLink}`}>
						Email everyone
					</Link>
				</div>
				{a.messages.length ? (
					<ul className="flex flex-col divide-y divide-border">
						{a.messages.map((m) => (
							<li key={m.id} className="py-2 text-sm">
								<p className="font-medium">{m.subject}</p>
								<p className="text-muted-foreground text-xs">
									{AUDIENCE_LABEL[m.audience]} · {m.recipientCount}{" "}
									{m.recipientCount === 1 ? "family" : "families"} · {m.sentBy}{" "}
									· {formatInCampusTz(m.createdAt, timezone, "datetime")}
								</p>
							</li>
						))}
					</ul>
				) : (
					<p className="text-muted-foreground text-sm">None yet.</p>
				)}
			</section>
		</div>
	);
}
