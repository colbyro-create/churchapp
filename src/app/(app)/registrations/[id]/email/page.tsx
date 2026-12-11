// Email everyone who registered (docs/07 § 58). Needs registration.edit.
// One email per family (to whoever filled in the registration). Logged and
// audited; a few per hour at most.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { emailEnabled } from "@/lib/email/send";
import { EmailEveryoneForm } from "@/modules/registrations/components/extras-forms";
import { getRoster } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Email everyone · Registration" };

export default async function EmailEveryonePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.edit")) notFound();
	const { id } = await params;
	const roster = await getRoster(user, id);
	if (!roster) notFound();
	return (
		<div className="flex max-w-2xl flex-col gap-4 rounded-3xl border border-border bg-card p-5">
			<div>
				<h2 className="font-bold font-heading text-xl">Email everyone</h2>
				<p className="text-muted-foreground text-sm">
					Send news about {roster.eventName} — a change of time, what to bring,
					where to park.
				</p>
			</div>
			<EmailEveryoneForm
				registrationId={id}
				counts={{ confirmed: roster.confirmed, waitlisted: roster.waitlisted }}
				emailOn={emailEnabled()}
			/>
		</div>
	);
}
