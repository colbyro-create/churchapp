"use client";

// "Turn on notifications" for this phone or computer (docs/07 § 43).
// iPhone/iPad only allow notifications for apps added to the Home Screen,
// so there we explain how instead of showing a button that can't work.

import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { removeSubscriptionAction, saveSubscriptionAction } from "../actions";

type Status =
	| "loading"
	| "unsupported"
	| "ios-home-screen"
	| "blocked"
	| "off"
	| "on";

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
	const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
	const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
	const out = new Uint8Array(new ArrayBuffer(raw.length));
	for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
	return out;
}

function isIos(): boolean {
	return (
		/iPad|iPhone|iPod/.test(navigator.userAgent) ||
		(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
	);
}

function isStandalone(): boolean {
	return (
		window.matchMedia("(display-mode: standalone)").matches ||
		(navigator as unknown as { standalone?: boolean }).standalone === true
	);
}

export function NotificationsToggle({
	publicKey,
	compact = false,
}: {
	/** VAPID public key; null when notifications aren't set up yet. */
	publicKey: string | null;
	compact?: boolean;
}) {
	const [status, setStatus] = useState<Status>("loading");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		(async () => {
			if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
				setStatus(
					isIos() && !isStandalone() ? "ios-home-screen" : "unsupported",
				);
				return;
			}
			if (Notification.permission === "denied") return setStatus("blocked");
			const reg = await navigator.serviceWorker.getRegistration("/");
			const sub = await reg?.pushManager.getSubscription();
			setStatus(sub ? "on" : "off");
		})().catch(() => setStatus("unsupported"));
	}, []);

	if (!publicKey) {
		return compact ? null : (
			<p className="text-muted-foreground text-sm">
				App notifications aren't switched on for the church yet.
			</p>
		);
	}

	async function turnOn() {
		if (!publicKey) return;
		setBusy(true);
		setError(null);
		try {
			const permission = await Notification.requestPermission();
			if (permission !== "granted") {
				setStatus(permission === "denied" ? "blocked" : "off");
				return;
			}
			const reg = await navigator.serviceWorker.register("/sw.js", {
				scope: "/",
			});
			await navigator.serviceWorker.ready;
			const sub =
				(await reg.pushManager.getSubscription()) ??
				(await reg.pushManager.subscribe({
					userVisibleOnly: true,
					applicationServerKey: keyBytes(publicKey),
				}));
			const json = sub.toJSON();
			const saved = await saveSubscriptionAction({
				endpoint: json.endpoint,
				keys: json.keys,
				userAgent: navigator.userAgent.slice(0, 300),
			});
			if (!saved.ok) throw new Error(saved.error.message);
			setStatus("on");
		} catch {
			setError("Couldn't turn on notifications. Please try again.");
		} finally {
			setBusy(false);
		}
	}

	async function turnOff() {
		setBusy(true);
		setError(null);
		try {
			const reg = await navigator.serviceWorker.getRegistration("/");
			const sub = await reg?.pushManager.getSubscription();
			if (sub) {
				await removeSubscriptionAction({ endpoint: sub.endpoint });
				await sub.unsubscribe();
			}
			setStatus("off");
		} catch {
			setError("Couldn't turn off notifications. Please try again.");
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="flex flex-col gap-2 text-sm">
			{status === "off" ? (
				<div>
					<Button type="button" onClick={turnOn} disabled={busy} size="sm">
						<Bell className="size-4" aria-hidden />
						{busy ? "Turning on…" : "Turn on notifications"}
					</Button>
				</div>
			) : null}
			{status === "on" ? (
				<div className="flex flex-wrap items-center gap-3">
					<span className="flex items-center gap-1">
						<Bell className="size-4" aria-hidden /> Notifications are on for
						this device.
					</span>
					<Button
						type="button"
						onClick={turnOff}
						disabled={busy}
						size="sm"
						variant="outline"
					>
						<BellOff className="size-4" aria-hidden /> Turn off
					</Button>
				</div>
			) : null}
			{status === "ios-home-screen" ? (
				<p className="text-muted-foreground">
					To get notifications on iPhone or iPad, add this app to your Home
					Screen first: tap the Share button, then “Add to Home Screen”. Open it
					from there and turn notifications on.
				</p>
			) : null}
			{status === "blocked" ? (
				<p className="text-muted-foreground">
					Notifications are blocked for this app. Turn them on in your device's
					Settings → Notifications.
				</p>
			) : null}
			{status === "unsupported" && !compact ? (
				<p className="text-muted-foreground">
					This browser can't show app notifications.
				</p>
			) : null}
			{error ? (
				<p role="alert" className="text-destructive">
					{error}
				</p>
			) : null}
		</div>
	);
}
