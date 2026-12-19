// Members app page views (docs/07 § 110): which "page" a web address is.
// Pure, so it's tested without a database.

const ID = "([\\w-]{1,64})";

const RULES: [RegExp, (m: RegExpExecArray) => string][] = [
	[/^\/my\/?$/, () => "home"],
	[/^\/my\/events\/?$/, () => "events"],
	[new RegExp(`^/my/events/${ID}/?$`), (m) => `event:${m[1]}`],
	[new RegExp(`^/events/${ID}/?$`), (m) => `event:${m[1]}`],
	[/^\/my\/media\/?$/, () => "sermons"],
	// One count for every message and series page: their ids can't be
	// checked without YouTube, so they aren't kept apart.
	[/^\/my\/media\/.+$/, () => "sermon"],
	[/^\/my\/groups\/?$/, () => "groups"],
	[new RegExp(`^/my/groups/${ID}(?:/.*)?$`), (m) => `group:${m[1]}`],
	[new RegExp(`^/join/${ID}/?$`), (m) => `group:${m[1]}`],
	[/^\/my\/serving(?:\/.*)?$/, () => "serving"],
	[/^\/my\/giving\/?$/, () => "giving"],
	[/^\/my\/prayer\/?$/, () => "prayer"],
	[/^\/my\/invite(?:\/.*)?$/, () => "invite"],
	[/^\/my\/check-in\/?$/, () => "check-in"],
	[new RegExp(`^/my/signups/${ID}(?:/register)?/?$`), (m) => `signup:${m[1]}`],
	[new RegExp(`^/signup/${ID}(?:/register)?/?$`), (m) => `signup:${m[1]}`],
	[/^\/my\/news\/?$/, () => "news"],
	// Pages are looked up by web address, then counted by id.
	[new RegExp(`^/(?:my/)?news/${ID}/?$`), (m) => `news:${m[1]}`],
	[/^\/my\/(?:profile|family)(?:\/.*)?$/, () => "profile"],
	[/^\/my\/notifications\/?$/, () => "alerts"],
	// "Join us Sunday" invite page (docs/07 § 111).
	[/^\/sunday(?:\/[\w-]{1,64})?\/?$/, () => "sunday"],
];

/** The page a path is, or null for pages we don't count. */
export function viewKeyFor(path: string): string | null {
	const clean = path.split(/[?#]/)[0] ?? "";
	for (const [re, key] of RULES) {
		const m = re.exec(clean);
		if (m) return key(m);
	}
	return null;
}

export const SECTION_LABELS: Record<string, string> = {
	home: "Home",
	events: "Events",
	event: "Events",
	sermons: "Sermons",
	sermon: "Sermons",
	groups: "Groups",
	group: "Groups",
	serving: "Serving",
	giving: "Giving",
	prayer: "Prayer",
	invite: "Invite",
	"check-in": "Check-in",
	signup: "Sign-ups",
	news: "News & pages",
	page: "News & pages",
	profile: "Profile & family",
	alerts: "Alerts",
	sunday: "Join us Sunday",
};

/** "event:abc" → "Events"; unknown → "Other". */
export function sectionOf(key: string): string {
	return SECTION_LABELS[key.split(":")[0] ?? ""] ?? "Other";
}

/** "2026-12-19" in the church's time zone. */
export function dayKey(d: Date, timezone: string): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(d);
}

/** The `n` day keys ending today, oldest first. */
export function lastDays(now: Date, n: number, timezone: string): string[] {
	const out: string[] = [];
	for (let i = n - 1; i >= 0; i--) {
		out.push(dayKey(new Date(now.getTime() - i * 86_400_000), timezone));
	}
	return [...new Set(out)];
}
