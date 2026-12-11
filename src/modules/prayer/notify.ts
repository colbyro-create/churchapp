// Tell admins, staff and prayer partners about a new prayer request (docs/07 § 49): an app
// alert and an email, without the request's words. Runs after the response.

import "server-only";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { later } from "@/modules/groups/automations";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import { prayerAlertEmail, prayerAlertPayload, senderLabel } from "./rules";

/**
 * Everyone who reads prayer requests (`prayer.read`): admin + staff, and
 * prayer partners — leaders/volunteers with a Prayer grant (docs/07 § 51).
 */
export async function prayerReaders() {
	return db.user.findMany({
		where: {
			deletedAt: null,
			OR: [
				{ role: { in: ["admin", "staff"] } },
				{
					role: { in: ["leader", "volunteer"] },
					moduleGrants: { some: { module: "prayer" } },
				},
			],
		},
		select: { id: true, email: true },
	});
}

export function prayerAlertLater(requestId: string): void {
	later((origin) => sendPrayerAlert(requestId, origin));
}

export async function sendPrayerAlert(
	requestId: string,
	origin: string,
	sender?: PushSender | null,
): Promise<{ emails: string[]; pushedUserIds: string[] }> {
	const r = await db.prayerRequest.findUnique({
		where: { id: requestId },
		select: {
			userId: true,
			wantsContact: true,
			person: { select: { firstName: true, lastName: true } },
			user: { select: { firstName: true, lastName: true } },
		},
	});
	if (!r) return { emails: [], pushedUserIds: [] };
	const name = r.person ?? r.user;
	const alert = {
		from: senderLabel(name.firstName, name.lastName),
		wantsContact: r.wantsContact,
	};
	const to = (await prayerReaders()).filter((u) => u.id !== r.userId);
	const userIds = to.map((u) => u.id);
	const payload = prayerAlertPayload(alert);
	if (sender === undefined) await sendPushToUsers(userIds, payload);
	else await sendPushToUsers(userIds, payload, sender);
	const emails = [...new Set(to.map((u) => u.email).filter(Boolean))];
	if (emailEnabled()) {
		const m = prayerAlertEmail(alert, origin);
		for (const email of emails) await sendEmail({ to: email, ...m });
	}
	return { emails, pushedUserIds: userIds };
}
