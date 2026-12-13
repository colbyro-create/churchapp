// Delete or archive a registration (docs/07 § 80). Its own page so the
// Actions menu leads straight here — no hunting for a button at the bottom
// of Settings. Archive is offered first because it keeps everything.

import { Archive, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	archiveRegistrationFormAction,
	deleteRegistrationFormAction,
} from "@/modules/registrations/actions";
import { getRegistrationHeader } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Delete · Registration" };

export default async function DeleteRegistrationPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	if (!can(user, "registration.manage")) redirect(`/registrations/${id}`);
	const h = await getRegistrationHeader(user, id);
	if (!h) notFound();
	const connected = Boolean(h.eventId);

	return (
		<div className="flex max-w-2xl flex-col gap-4">
			{h.archivedAt ? null : (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
					<h2 className="flex items-center gap-2 font-bold font-heading text-xl">
						<Archive className="size-5" aria-hidden /> Archive it instead?
					</h2>
					<p>
						Archiving closes sign-ups and moves it off the list. Everyone who
						signed up, payments and answers are kept, and you can bring it back
						any time from <strong>Registrations → Show → Archived</strong>.
					</p>
					<form action={archiveRegistrationFormAction}>
						<input type="hidden" name="id" value={h.id} />
						<input type="hidden" name="archived" value="true" />
						<Button type="submit">
							<Archive className="size-4" aria-hidden /> Archive
						</Button>
					</form>
				</section>
			)}

			<section className="flex flex-col gap-3 rounded-3xl border border-destructive/40 bg-card p-5">
				<h2 className="flex items-center gap-2 font-bold font-heading text-destructive text-xl">
					<Trash2 className="size-5" aria-hidden />
					{connected ? "Turn off sign-ups" : "Delete registration"}
				</h2>
				<p>
					{connected
						? "The sign-up page goes away and the calendar event stays. Who signed up is kept in the records."
						: "The registration and its sign-up page go away for good — you can't bring it back from here. Who signed up is kept in the records."}
				</p>
				<form action={deleteRegistrationFormAction}>
					<input type="hidden" name="id" value={h.id} />
					<Button type="submit" variant="destructive">
						<Trash2 className="size-4" aria-hidden />
						{connected ? "Turn off sign-ups" : "Delete registration"}
					</Button>
				</form>
			</section>
		</div>
	);
}
