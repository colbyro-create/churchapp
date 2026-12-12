// Form alerts (docs/07 § 64): admins and staff hear about each new one when
// the form says so. Only the form's title and the sender's name go out —
// never the answers — and a child is never named.

import "server-only";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import { staffAlertEmail, staffAlertPayload } from "./rules";

export async function sendNewSubmissionAlert(
	submissionId: string,
	origin: string,
	sender?: PushSender | null,
	now = new Date(),
): Promise<{ userIds: string[]; personName: string | null }> {
	const s = await db.formSubmission.findUnique({
		where: { id: submissionId },
		select: {
			id: true,
			form: { select: { id: true, title: true, notifyStaff: true } },
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
		},
	});
	if (!s?.form.notifyStaff) return { userIds: [], personName: null };
	// Named only from an adult's record. No record means the sender didn't
	// confirm they're 18 or older, so the alert stays nameless.
	const personName =
		s.person && !isProtectedMinor(s.person.birthdate, now)
			? `${s.person.nickname || s.person.firstName} ${s.person.lastName}`.trim()
			: null;
	const staff = await db.user.findMany({
		where: { deletedAt: null, role: { in: ["admin", "staff"] } },
		select: { id: true, email: true },
	});
	const text = {
		formTitle: s.form.title,
		personName,
		origin,
		path: `/people/forms/${s.form.id}/responses/${s.id}`,
	};
	const ids = staff.map((u) => u.id);
	if (sender === undefined) await sendPushToUsers(ids, staffAlertPayload(text));
	else await sendPushToUsers(ids, staffAlertPayload(text), sender);
	if (emailEnabled()) {
		const m = staffAlertEmail(text);
		for (const email of new Set(staff.map((u) => u.email).filter(Boolean)))
			await sendEmail({ to: email, ...m });
	}
	return { userIds: ids, personName };
}
