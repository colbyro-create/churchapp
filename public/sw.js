// Heart City service worker — app notifications only (docs/07 § 43).
// No offline caching: pages always come fresh from the server.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
	event.waitUntil(self.clients.claim()),
);

self.addEventListener("push", (event) => {
	let data = {};
	try {
		data = event.data ? event.data.json() : {};
	} catch {
		data = {};
	}
	const url =
		typeof data.url === "string" &&
		data.url.startsWith("/") &&
		!data.url.startsWith("//")
			? data.url
			: "/my";
	event.waitUntil(
		self.registration.showNotification(data.title || "Heart City Church", {
			body: data.body || "",
			icon: "/icons/my-192.png",
			badge: "/icons/my-192.png",
			tag: data.tag,
			renotify: Boolean(data.tag),
			data: { url },
		}),
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const url = new URL(
		event.notification.data?.url || "/my",
		self.location.origin,
	).href;
	event.waitUntil(
		self.clients
			.matchAll({ type: "window", includeUncontrolled: true })
			.then((list) => {
				for (const client of list) {
					if (
						new URL(client.url).origin === self.location.origin &&
						"navigate" in client
					) {
						return client.focus().then(() => client.navigate(url));
					}
				}
				return self.clients.openWindow(url);
			}),
	);
});
