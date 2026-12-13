// Configuration → Settings (docs/07 § 56): spots, waitlist, how people sign
// up, open/close dates, cost (when there are no selection types), the note,
// open/close now, and turning sign-ups off.

import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	deleteRegistrationFormAction,
	setRegistrationClosedFormAction,
} from "@/modules/registrations/actions";
import { SettingsForm } from "@/modules/registrations/components/settings-form";
import { getRegistrationConfig } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings · Registration" };

export default async function RegistrationSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ saved?: string; new?: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const { saved, new: isNew } = await searchParams;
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
	const here = `/registrations/${r.id}/configuration/settings`;

	return (
		<>
			<h2 className="font-bold font-heading text-xl">Settings</h2>
			{isNew ? (
				<p className="rounded-2xl bg-hc-teal/15 p-3 text-sm">
					Your registration is ready. Set the details below, add selection types
					(like Student and Leader) and questions, then share the sign-up page.
				</p>
			) : null}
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

			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Open or close</h3>
				<p className="text-muted-foreground text-sm">
					{r.isClosed
						? "Registration is closed by hand. Nobody new can sign up."
						: "Close registration early if you have enough people."}
				</p>
				<form action={setRegistrationClosedFormAction}>
					<input type="hidden" name="id" value={r.id} />
					<input
						type="hidden"
						name="isClosed"
						value={r.isClosed ? "false" : "true"}
					/>
					<input type="hidden" name="back" value={here} />
					<Button type="submit" variant="outline">
						{r.isClosed ? "Reopen registration" : "Close registration"}
					</Button>
				</form>
			</section>

			<section
				id="delete"
				className="flex flex-col gap-3 rounded-3xl border border-destructive/40 bg-card p-4"
			>
				<h3 className="font-bold font-heading text-destructive">
					{r.eventId ? "Turn off sign-ups" : "Delete registration"}
				</h3>
				<p className="text-sm">
					{r.eventId
						? "The sign-up page goes away. If you turn sign-ups back on later, everyone who signed up is still there."
						: "The registration and its sign-up page go away. Who signed up is kept in the records."}
				</p>
				<form action={deleteRegistrationFormAction}>
					<input type="hidden" name="id" value={r.id} />
					<Button type="submit" variant="outline" className="text-destructive">
						{r.eventId ? "Turn off sign-ups" : "Delete registration"}
					</Button>
				</form>
			</section>
		</>
	);
}
