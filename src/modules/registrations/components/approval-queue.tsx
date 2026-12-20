// "Waiting for your OK" on the Registrations tab (docs/07 § 114).

import { Check, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import {
	approveSubmissionFormAction,
	declineSubmissionFormAction,
} from "../actions";
import type { WaitingApproval } from "../approval-queries";

export function ApprovalQueue({
	registrationId,
	rows,
	timezone,
	canEdit,
}: {
	registrationId: string;
	rows: WaitingApproval[];
	timezone: string;
	canEdit: boolean;
}) {
	if (!rows.length) return null;
	return (
		<section
			aria-labelledby="approve-h"
			className="flex flex-col gap-3 rounded-3xl border-2 border-hc-sun/70 bg-hc-sun/10 p-4"
		>
			<h2
				id="approve-h"
				className="flex items-center gap-2 font-bold font-heading text-lg"
			>
				<Clock className="size-5" aria-hidden />
				Waiting for your OK
				<span className="rounded-full bg-hc-sun/50 px-2.5 py-0.5 text-sm tabular-nums">
					{rows.length}
				</span>
			</h2>
			<p className="text-muted-foreground text-sm">
				Their spots are held. Approve to send the confirmation and ticket, or
				decline to cancel and open the spots back up.
			</p>
			<ul className="flex flex-col gap-2">
				{rows.map((s) => (
					<li
						key={s.id}
						className="flex flex-col gap-3 rounded-2xl bg-card p-4 sm:flex-row sm:items-start sm:justify-between"
					>
						<div className="min-w-0">
							<p className="font-semibold">
								#{s.number} · {s.people.join(", ")}
							</p>
							<p className="text-muted-foreground text-sm">
								{s.contact ? `From ${s.contact} · ` : ""}
								{formatInCampusTz(s.since, timezone, "long")}
								{s.scholarshipRequested ? " · asked for a scholarship" : ""}
							</p>
							<a
								href={`/registrations/${registrationId}/submissions/${s.id}`}
								className="text-hc-accent text-sm underline"
							>
								See answers
							</a>
						</div>
						{canEdit ? (
							<div className="flex shrink-0 flex-col gap-2 sm:items-end">
								<form action={approveSubmissionFormAction}>
									<input type="hidden" name="id" value={s.id} />
									<input
										type="hidden"
										name="registrationId"
										value={registrationId}
									/>
									<Button type="submit" className="h-11 rounded-full px-5">
										<Check className="size-4" aria-hidden />
										Approve
									</Button>
								</form>
								<details className="w-full sm:w-72">
									<summary className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-full border border-border px-5 font-semibold text-sm">
										<X className="size-4" aria-hidden />
										Decline…
									</summary>
									<form
										action={declineSubmissionFormAction}
										className="mt-2 flex flex-col gap-2"
									>
										<input type="hidden" name="id" value={s.id} />
										<input
											type="hidden"
											name="registrationId"
											value={registrationId}
										/>
										<label
											htmlFor={`note-${s.id}`}
											className="font-medium text-sm"
										>
											Note in the email (optional)
										</label>
										<textarea
											id={`note-${s.id}`}
											name="note"
											rows={2}
											maxLength={1000}
											className="rounded-xl border border-input bg-background px-3 py-2 text-base"
										/>
										<Button
											type="submit"
											variant="outline"
											className="h-11 rounded-full text-destructive"
										>
											Decline and cancel
										</Button>
									</form>
								</details>
							</div>
						) : null}
					</li>
				))}
			</ul>
		</section>
	);
}
