// Configuration → Reminders (docs/07 § 58): emails before the event to
// everyone confirmed, sent once by the daily job (needs the Resend key and
// the cron secret).

import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { emailEnabled } from "@/lib/email/send";
import { getChurchPlace } from "@/modules/calendar/queries";
import { ReminderForm } from "@/modules/registrations/components/extras-forms";
import { removeReminderFormAction } from "@/modules/registrations/extras-actions";
import { getReminders } from "@/modules/registrations/extras-queries";
import { reminderLabel } from "@/modules/registrations/extras-rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reminders · Registration" };

export default async function RemindersPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const [reminders, { timezone }] = await Promise.all([
		getReminders(user, id),
		getChurchPlace(),
	]);
	return (
		<>
			<div>
				<h2 className="font-bold font-heading text-xl">Reminders</h2>
				<p className="text-muted-foreground text-sm">
					Emails sent before the event to the person who registered each family,
					with the time, place and your note. They go out once, in the morning.
				</p>
			</div>
			{!emailEnabled() ? (
				<p className="rounded-xl bg-hc-sun/30 p-3 text-sm">
					Email isn't set up yet, so reminders won't send until an admin adds
					the Resend key in Vercel.
				</p>
			) : null}
			{reminders.map((r) => (
				<section
					key={r.id}
					className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4"
				>
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<h3 className="font-bold font-heading">
							{reminderLabel(r.daysBefore)}
						</h3>
						<span className="text-muted-foreground text-xs">
							{r.sentAt
								? `Sent ${formatInCampusTz(r.sentAt, timezone, "date")} to ${r.sentCount ?? 0}`
								: "Not sent yet"}
						</span>
					</div>
					{r.message ? (
						<p className="whitespace-pre-wrap text-sm">{r.message}</p>
					) : null}
					{!r.sentAt ? (
						<details>
							<summary className="cursor-pointer text-hc-accent text-sm">
								Edit
							</summary>
							<div className="mt-3 flex flex-col gap-3">
								<ReminderForm
									registrationId={id}
									initial={{
										id: r.id,
										daysBefore: r.daysBefore,
										message: r.message ?? "",
									}}
								/>
								<form action={removeReminderFormAction}>
									<input type="hidden" name="id" value={r.id} />
									<input type="hidden" name="registrationId" value={id} />
									<Button
										type="submit"
										variant="ghost"
										className="text-destructive"
									>
										Remove reminder
									</Button>
								</form>
							</div>
						</details>
					) : null}
				</section>
			))}
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Add a reminder</h3>
				<ReminderForm registrationId={id} />
			</section>
		</>
	);
}
