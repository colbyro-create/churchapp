// Members-app links people share (QR codes, texts, the website) that have a
// public version: someone not signed in gets "Log in / Continue as guest"
// there instead of the sign-in page (docs/07 § 55). Used by the proxy.

export function guestPathFor(pathname: string): string | null {
	const group = /^\/my\/groups\/([\w-]{1,64})\/?$/.exec(pathname);
	if (group) return `/join/${group[1]}`;
	const signup = /^\/my\/signups\/([\w-]{1,64})(\/register)?\/?$/.exec(
		pathname,
	);
	if (signup) return `/signup/${signup[1]}${signup[2] ?? ""}`;
	// Events (docs/07 § 111 invite links).
	const event = /^\/my\/events\/([\w-]{1,64})\/?$/.exec(pathname);
	if (event) return `/events/${event[1]}`;
	// Group events from a share link (docs/07 § 112).
	const groupEvent =
		/^\/my\/group-events\/([\w-]{1,64})\/?$/.exec(pathname) ??
		/^\/my\/groups\/[\w-]{1,64}\/events\/([\w-]{1,64})\/?$/.exec(pathname);
	if (groupEvent) return `/group-events/${groupEvent[1]}`;
	// Announcements & pages (docs/07 § 110).
	const news = /^\/my\/news\/([a-z0-9-]{1,80})\/?$/.exec(pathname);
	if (news) return `/news/${news[1]}`;
	return null;
}
