// Facility request emails + alerts (docs/07 § 52). Run after the response;
// email is off until RESEND_API_KEY is set, app alerts until VAPID keys.

import "server-only";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import { decisionEmail, receivedEmail, staffAlert } from "./rules";

const summarySelect = {
	name: true,
	email: true,
	eventName: true,
	startDate: true,
	endDate: true,
	startTime: true,
	endTime: true,
	status: true,
	decisionNote: true,
} as const;

/** People who review requests (`facility.review`). */
export async function facilityReviewers() {
	return db.user.findMany({
		where: {
			deletedAt: null,
			OR: [
				{ role: { in: ["admin", "staff"] } },
				{
					role: "leader",
					moduleGrants: { some: { module: "calendar", level: "manage" } },
				},
			],
		},
		select: { id: true, email: true },
	});
}

/** New request: thank the requester; alert the reviewers. */
export async function sendFacilityReceived(
	requestId: string,
	origin: string,
	sender?: PushSender | null,
): Promise<{ reviewerIds: string[] }> {
	const r = await db.facilityRequest.findUnique({
		where: { id: requestId },
		select: summarySelect,
	});
	if (!r) return { reviewerIds: [] };
	const reviewers = await facilityReviewers();
	const alert = staffAlert(r, origin);
	const ids = reviewers.map((u) => u.id);
	if (sender === undefined) await sendPushToUsers(ids, alert.push);
	else await sendPushToUsers(ids, alert.push, sender);
	if (emailEnabled()) {
		await sendEmail({ to: r.email, ...receivedEmail(r) });
		for (const email of new Set(reviewers.map((u) => u.email).filter(Boolean)))
			await sendEmail({ to: email, ...alert.email });
	}
	return { reviewerIds: ids };
}

/** Approved or declined: tell the requester. */
export async function sendFacilityDecision(requestId: string): Promise<void> {
	const r = await db.facilityRequest.findUnique({
		where: { id: requestId },
		select: summarySelect,
	});
	if (!r || r.status === "pending" || !emailEnabled()) return;
	await sendEmail({
		to: r.email,
		...decisionEmail(r, r.status === "approved", r.decisionNote),
	});
}
