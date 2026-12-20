// QR ticket form actions (docs/07 § 114). registration.edit.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { str } from "./form-helpers";
import { normalizeTicket } from "./options-rules";
import { _checkInTicket } from "./tickets";

/** "Check in everyone" on a scanned ticket. */
export async function checkInTicketFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const code = str(formData, "code");
	const ids = formData
		.getAll("registrantId")
		.filter((v) => typeof v === "string");
	const res = await _checkInTicket(user, {
		code,
		registrantIds: ids.length ? ids : undefined,
	});
	revalidatePath(`/registrations/${res.registrationId}`, "layout");
	revalidatePath(`/t/${normalizeTicket(code) ?? code}`);
}

/** The Check-in tab's "Type a ticket code" box → the ticket page. */
export async function findTicketFormAction(formData: FormData) {
	const user = await getCurrentUser();
	requirePermission(user, "registration.edit");
	const code = normalizeTicket(str(formData, "code"));
	const back = str(formData, "registrationId");
	if (!code) {
		redirect(`/registrations/${back}/check-in?ticket=bad`);
	}
	redirect(`/t/${code}?back=${encodeURIComponent(back)}`);
}
