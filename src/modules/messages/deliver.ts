// Sending church messages (docs/07 § 115): app notifications and emails.
// Called from after() once a message is due, from the opportunistic check
// in the app layouts (at most once a minute per server), and from the
// daily cron — never from a page directly.
//
// Vercel Hobby runs crons once a day, so a scheduled message goes out the
// next time anyone uses either app after its time (usually within
// minutes), and at the latest at the morning cron run.

import "server-only";
import { db } from "@/lib/db";
import { emailEnabled, sendEmailBatch } from "@/lib/email/send";
import { emailTokens, stopLink } from "@/modules/church-email/tokens";
import { later } from "@/modules/groups/automations";
import { pushConfig } from "@/modules/notifications/config";
import { clip } from "@/modules/notifications/payload";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import { ATTACH_BUTTON, type AttachKind, messageEmailText } from "./rules";

const BATCH = 100;

/** Send one message, if it's due and nobody else has claimed it. */
export async function deliverChurchMessage(
	messageId: string,
	origin: string,
	{ now = new Date(), sender }: { now?: Date; sender?: PushSender | null } = {},
): Promise<{ pushed: number; emailed: number } | null> {
	const claim = await db.churchMessage.updateMany({
		where: {
			id: messageId,
			sentAt: null,
			canceledAt: null,
			sendAt: { lte: now },
		},
		data: { sentAt: now },
	});
	if (claim.count === 0) return null;
	const m = await db.churchMessage.findUniqueOrThrow({
		where: { id: messageId },
		select: {
			id: true,
			title: true,
			body: true,
			byPush: true,
			byEmail: true,
			attachKind: true,
		},
	});
	let pushed = 0;
	if (m.byPush) pushed = await pushAll(m, sender);
	let emailed = 0;
	if (m.byEmail && emailEnabled()) emailed = await emailAll(m, origin);
	await db.churchMessage.update({
		where: { id: m.id },
		data: { finishedAt: new Date(), pushCount: pushed, emailCount: emailed },
	});
	return { pushed, emailed };
}

async function pushAll(
	m: { id: string; title: string; body: string },
	sender: PushSender | null | undefined,
): Promise<number> {
	if (sender === undefined && !pushConfig()) return 0;
	const rows = await db.churchMessageRecipient.findMany({
		where: { messageId: m.id, userId: { not: null } },
		select: { userId: true },
	});
	const userIds = [
		...new Set(rows.map((r) => r.userId).filter((u): u is string => !!u)),
	];
	// Only accounts with a phone or computer that has notifications on.
	const withDevice = new Set(
		(
			await db.pushSubscription.findMany({
				where: { userId: { in: userIds } },
				select: { userId: true },
				distinct: ["userId"],
			})
		).map((s) => s.userId),
	);
	if (!withDevice.size) return 0;
	const payload = {
		title: clip(m.title, 60),
		body: clip(m.body, 160),
		url: `/my/messages/${m.id}`,
		tag: `church-message-${m.id}`,
	};
	const ids = [...withDevice];
	const { sent } =
		sender === undefined
			? await sendPushToUsers(ids, payload)
			: await sendPushToUsers(ids, payload, sender);
	if (!sent) return 0;
	const done = await db.churchMessageRecipient.updateMany({
		where: { messageId: m.id, userId: { in: ids } },
		data: { pushed: true },
	});
	return done.count;
}

async function emailAll(
	m: { id: string; title: string; body: string; attachKind: AttachKind },
	origin: string,
): Promise<number> {
	let emailed = 0;
	for (;;) {
		const batch = await db.churchMessageRecipient.findMany({
			where: { messageId: m.id, email: { not: null }, emailed: false },
			orderBy: { id: "asc" },
			take: BATCH,
			select: {
				id: true,
				email: true,
				personId: true,
				person: { select: { emailOptOutAt: true } },
			},
		});
		if (!batch.length) break;
		const go = batch.filter((r) => !r.person.emailOptOutAt);
		const skip = batch.filter((r) => r.person.emailOptOutAt);
		if (skip.length) {
			// Turned emails off since it was written: never try again.
			await db.churchMessageRecipient.updateMany({
				where: { id: { in: skip.map((r) => r.id) } },
				data: { email: null },
			});
		}
		if (!go.length) continue;
		const tokens = await emailTokens(go.map((r) => r.personId));
		const ok = await sendEmailBatch(
			go.map((r) => {
				const token = tokens.get(r.personId);
				return {
					to: r.email as string,
					subject: m.title,
					text: messageEmailText({
						body: m.body,
						link: `${origin}/m/${r.id}`,
						button:
							m.attachKind === "none"
								? "Open in the app"
								: ATTACH_BUTTON[m.attachKind],
						stopLink: token ? stopLink(origin, token) : null,
					}),
				};
			}),
		);
		await db.churchMessageRecipient.updateMany({
			where: { id: { in: go.map((r) => r.id) } },
			// A failed batch isn't retried (no double emails): clear the address.
			data: ok ? { emailed: true } : { email: null },
		});
		if (ok) emailed += go.length;
	}
	return emailed;
}

/** Send every message whose time has come. */
export async function runDueMessages({
	origin,
	now = new Date(),
}: {
	origin: string;
	now?: Date;
}): Promise<number> {
	const due = await db.churchMessage.findMany({
		where: { sentAt: null, canceledAt: null, sendAt: { lte: now } },
		orderBy: { sendAt: "asc" },
		take: 10,
		select: { id: true },
	});
	let sent = 0;
	for (const d of due) {
		if (await deliverChurchMessage(d.id, origin, { now })) sent++;
	}
	return sent;
}

let lastCheck = 0;

/**
 * Called from the app layouts: at most once a minute per server, look for
 * scheduled messages that are due (one small indexed query) and send them
 * after the page has gone out.
 */
export function kickDueMessages(now = Date.now()): void {
	if (now - lastCheck < 60_000) return;
	lastCheck = now;
	later(async (origin) => {
		const due = await db.churchMessage.count({
			where: { sentAt: null, canceledAt: null, sendAt: { lte: new Date() } },
		});
		if (due) await runDueMessages({ origin });
	});
}
