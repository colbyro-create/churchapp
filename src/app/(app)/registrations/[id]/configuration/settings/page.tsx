// Set up → Tickets & prices → Spots & dates (docs/07 §§ 56, 97): spots,
// waitlist, how people sign up, open/close dates, cost (when there are no
// ticket types) and the note. Open/close now and delete live on Publish.

import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { SettingsForm } from "@/modules/registrations/components/settings-form";
import { getRegistrationConfig } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Spots & dates · Registration" };

export default async function RegistrationSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ saved?: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const { saved } = await searchParams;
	const r = await getRegistrationConfig(user, id);
	if (!r) notFound();
	const { timezone } = await getChurchPlace();
	const local = (d: Date | null) =>
		d ? formatInCampusTz(d, timezone, "inputDatetimeLocal") : "";
	const cost = r.costCents
		? r.costCents % 100 === 0
			? String(r.costCents / 100)
			: (r.costCents / 100).toFixed(2)
		: "";

	return (
		<>
			<h3 className="font-bold font-heading text-lg">Spots & dates</h3>
			{saved ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3 text-sm"
				>
					<CheckCircle2 className="size-4" aria-hidden /> Saved.
				</p>
			) : null}
			{r.event?.approvalStatus === "pending" ? (
				<p className="rounded-2xl bg-hc-sun p-3 text-hc-deep text-sm">
					This event is waiting for approval. Sign-ups open once it's approved.
				</p>
			) : null}

			<section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4">
				<SettingsForm
					hasSelectionTypes={r.hasSelectionTypes}
					initial={{
						id: r.id,
						capacity: r.capacity ? String(r.capacity) : "",
						waitlistEnabled: r.waitlistEnabled,
						opensAt: local(r.opensAt),
						closesAt: local(r.closesAt),
						mode: r.mode,
						cost,
						instructions: r.instructions ?? "",
					}}
				/>
			</section>
		</>
	);
}
