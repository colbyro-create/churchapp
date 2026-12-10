// App (push) notification settings (docs/07 § 43).
//
// Env (Vercel → Settings → Environment Variables), made on Account
// settings → Notifications (admin):
//   VAPID_PUBLIC_KEY   shared with phones so they accept our notifications
//   VAPID_PRIVATE_KEY  secret; signs each notification
//   VAPID_SUBJECT      optional contact, default mailto:info@heartcitychurch.net
// When the keys are missing, notifications are "off": the Turn on button
// says so and nothing is sent.

import "server-only";

export type PushConfig = {
	publicKey: string;
	privateKey: string;
	subject: string;
};

export function pushConfig(
	env: Record<string, string | undefined> = process.env,
): PushConfig | null {
	const publicKey = env.VAPID_PUBLIC_KEY?.trim();
	const privateKey = env.VAPID_PRIVATE_KEY?.trim();
	if (!publicKey || !privateKey) return null;
	const subject =
		env.VAPID_SUBJECT?.trim() || "mailto:info@heartcitychurch.net";
	return { publicKey, privateKey, subject };
}

/** Only the public half — safe to send to the browser. */
export function pushPublicKey(): string | null {
	return pushConfig()?.publicKey ?? null;
}
