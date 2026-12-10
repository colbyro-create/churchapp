// App notification actions (docs/07 § 43).
// - notifications.subscribe (everyone signed in): turn notifications on/off
//   on your own device; mute a group chat you can read.
// - notifications.setup (admin): make a VAPID key pair to paste into
//   Vercel. The keys are shown once and never stored or logged by us.

"use server";

import { revalidatePath } from "next/cache";
import webpush from "web-push";
import { z } from "zod";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError } from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { loadChatAccess } from "@/modules/groups/chat-access";

const b64url = z
	.string()
	.min(8)
	.max(200)
	.regex(/^[A-Za-z0-9_-]+=*$/);

const subscriptionSchema = z.object({
	endpoint: z
		.string()
		.url()
		.max(1000)
		.refine((u) => u.startsWith("https://"), "https only"),
	keys: z.object({ p256dh: b64url, auth: b64url }),
	userAgent: z.string().max(300).optional(),
});
const endpointSchema = z.object({ endpoint: z.string().url().max(1000) });
const muteSchema = z.object({ groupId: z.string().min(1), muted: z.boolean() });

/** Save this device. An endpoint already saved moves to this user. */
export async function _saveSubscription(user: AppUser, input: unknown) {
	const f = subscriptionSchema.parse(input);
	requirePermission(user, "notifications.subscribe");
	await db.pushSubscription.upsert({
		where: { endpoint: f.endpoint },
		create: {
			userId: user.id,
			endpoint: f.endpoint,
			p256dh: f.keys.p256dh,
			auth: f.keys.auth,
			userAgent: f.userAgent ?? null,
		},
		update: {
			userId: user.id,
			p256dh: f.keys.p256dh,
			auth: f.keys.auth,
			userAgent: f.userAgent ?? null,
		},
	});
}

/** Forget this device (only your own). */
export async function _removeSubscription(user: AppUser, input: unknown) {
	const { endpoint } = endpointSchema.parse(input);
	requirePermission(user, "notifications.subscribe");
	await db.pushSubscription.deleteMany({
		where: { endpoint, userId: user.id },
	});
}

export async function _setChatMuted(user: AppUser, input: unknown) {
	const f = muteSchema.parse(input);
	requirePermission(user, "notifications.subscribe");
	const chat = await loadChatAccess(user, f.groupId);
	if (!chat?.access.read) throw new NotFoundError("Group", f.groupId);
	if (f.muted) {
		await db.groupChatMute.upsert({
			where: { groupId_userId: { groupId: f.groupId, userId: user.id } },
			create: { groupId: f.groupId, userId: user.id },
			update: {},
		});
	} else {
		await db.groupChatMute.deleteMany({
			where: { groupId: f.groupId, userId: user.id },
		});
	}
}

/** A fresh key pair for Vercel. Never stored; only the fact is audited. */
export async function _makeVapidKeys(
	user: AppUser,
): Promise<{ publicKey: string; privateKey: string }> {
	requirePermission(user, "notifications.setup");
	const keys = webpush.generateVAPIDKeys();
	await audit({
		actorUserId: user.id,
		action: "notifications.keys_made",
		entityType: "User",
		entityId: user.id,
	});
	return keys;
}

// ─── Wrappers ──────────────────────────────────────────────────────────────

export async function saveSubscriptionAction(
	input: unknown,
): Promise<ActionResult<null>> {
	try {
		await _saveSubscription(await getCurrentUser(), input);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function removeSubscriptionAction(
	input: unknown,
): Promise<ActionResult<null>> {
	try {
		await _removeSubscription(await getCurrentUser(), input);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function setChatMutedFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _setChatMuted(user, {
		groupId: String(formData.get("groupId") ?? ""),
		muted: formData.get("muted") === "true",
	});
	revalidatePath("/groups", "layout");
	revalidatePath("/my", "layout");
}

export type KeysState = {
	keys?: { publicKey: string; privateKey: string };
	error?: string;
};

export async function makeVapidKeysFormAction(
	_prev: KeysState,
	_formData: FormData,
): Promise<KeysState> {
	try {
		return { keys: await _makeVapidKeys(await getCurrentUser()) };
	} catch (err) {
		return { error: toActionError(err).error.message };
	}
}
