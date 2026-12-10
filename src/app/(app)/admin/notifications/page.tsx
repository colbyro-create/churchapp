// Admin → Notifications (docs/07 § 43): is the app allowed to send
// notifications yet, and the one-time key setup for Vercel.

import { Bell } from "lucide-react";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { MakeKeys } from "@/modules/notifications/components/make-keys";
import { NotificationsToggle } from "@/modules/notifications/components/notifications-toggle";
import { pushPublicKey } from "@/modules/notifications/config";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

const card = "flex flex-col gap-3 rounded-2xl border border-border bg-card p-5";

export default async function AdminNotificationsPage() {
	const user = await getCurrentUser();
	requirePermission(user, "notifications.setup");
	const key = pushPublicKey();
	const devices = await db.pushSubscription.count();
	return (
		<main className="flex flex-col gap-5">
			<h1 className="flex items-center gap-2 font-heading font-semibold text-2xl">
				<Bell className="size-6" aria-hidden /> App notifications
			</h1>
			<section className={card}>
				<h2 className="font-heading font-semibold">Status</h2>
				{key ? (
					<p className="text-sm">
						✅ Notifications are switched on. {devices}{" "}
						{devices === 1 ? "device has" : "devices have"} them turned on.
					</p>
				) : (
					<p className="text-sm">
						Not set up yet. Follow the steps below once — it takes about two
						minutes.
					</p>
				)}
				<NotificationsToggle publicKey={key} />
			</section>
			{key ? null : (
				<section className={card}>
					<h2 className="font-heading font-semibold">One-time setup</h2>
					<ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
						<li>Tap “Make notification keys” below. Two keys appear.</li>
						<li>
							In another tab open vercel.com → your <b>churchapp</b> project →{" "}
							<b>Settings</b> → <b>Environment Variables</b>.
						</li>
						<li>
							Add the first one: Key <code>VAPID_PUBLIC_KEY</code>, Value = tap
							Copy next to key 1 and paste. Tick <b>Production</b>, Save.
						</li>
						<li>
							Add the second one the same way: Key{" "}
							<code>VAPID_PRIVATE_KEY</code>, Value = key 2. This one is secret
							— don't send it to anyone.
						</li>
						<li>
							In Vercel open <b>Deployments</b>, tap ⋯ on the top one →{" "}
							<b>Redeploy</b>. When it's done, come back here — the status turns
							green.
						</li>
					</ol>
					<MakeKeys />
				</section>
			)}
		</main>
	);
}
