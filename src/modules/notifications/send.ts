// Sending app notifications (docs/07 § 43). Each user can have several
// devices; dead ones (the push service says 404/410) are removed.

import "server-only";
import webpush from "web-push";
import { db } from "@/lib/db";
import { pushConfig } from "./config";
import { type PushPayload, safePath } from "./payload";

type Subscription = {
	endpoint: string;
	keys: { p256dh: string; auth: string };
};
export type PushSender = (
	sub: Subscription,
	payload: string,
) => Promise<{ statusCode: number }>;

function realSender(): PushSender | null {
	const cfg = pushConfig();
	if (!cfg) return null;
	return (sub, payload) =>
		webpush.sendNotification(sub, payload, {
			TTL: 60 * 60 * 24,
			urgency: "normal",
			vapidDetails: {
				subject: cfg.subject,
				publicKey: cfg.publicKey,
				privateKey: cfg.privateKey,
			},
		});
}

export async function sendPushToUsers(
	userIds: ReadonlyArray<string>,
	payload: PushPayload,
	sender: PushSender | null = realSender(),
): Promise<{ sent: number; removed: number }> {
	if (!sender || userIds.length === 0) return { sent: 0, removed: 0 };
	const subs = await db.pushSubscription.findMany({
		where: { userId: { in: [...userIds] } },
		select: { id: true, endpoint: true, p256dh: true, auth: true },
	});
	const body = JSON.stringify({ ...payload, url: safePath(payload.url) });
	let sent = 0;
	const dead: string[] = [];
	const used: string[] = [];
	await Promise.all(
		subs.map(async (s) => {
			try {
				await sender(
					{ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
					body,
				);
				sent += 1;
				used.push(s.id);
			} catch (err) {
				const code = (err as { statusCode?: number }).statusCode;
				if (code === 404 || code === 410) dead.push(s.id);
				else console.error("[push] send failed", { code });
			}
		}),
	);
	if (dead.length) {
		await db.pushSubscription.deleteMany({ where: { id: { in: dead } } });
	}
	if (used.length) {
		await db.pushSubscription.updateMany({
			where: { id: { in: used } },
			data: { lastUsedAt: new Date() },
		});
	}
	return { sent, removed: dead.length };
}
