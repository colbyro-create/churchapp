// Members app Home (docs/07 § 90) — pure rules, no database.
// - The Sunday card's countdown and label.
// - "Your week": serving, group meetings / updates and sign-ups in the
//   next 7 days, in date order.
// - The Sunday card's silent video: which files are allowed.

export const MAX_HERO_VIDEO_BYTES = 30 * 1024 * 1024;
export const HERO_VIDEO_TYPES: Record<string, string> = {
	mp4: "video/mp4",
	m4v: "video/mp4",
	mov: "video/quicktime",
};
export const HERO_VIDEO_ACCEPT = "video/mp4,video/quicktime,.mp4,.m4v,.mov";

function ext(name: string): string {
	const i = name.lastIndexOf(".");
	return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}

export function checkHeroVideo(
	fileName: string,
	size: number,
):
	| { ok: true; ext: string; contentType: string }
	| { ok: false; message: string } {
	const e = ext(fileName);
	const contentType = HERO_VIDEO_TYPES[e];
	if (!contentType) {
		return { ok: false, message: "Choose an MP4 or MOV video." };
	}
	if (!Number.isFinite(size) || size <= 0) {
		return { ok: false, message: "That video is empty." };
	}
	if (size > MAX_HERO_VIDEO_BYTES) {
		return {
			ok: false,
			message: "That video is too big. Keep it under 30 MB (10–20 seconds).",
		};
	}
	return { ok: true, ext: e, contentType };
}

export function heroKey(
	kind: "photo" | "video",
	id: string,
	extension: string,
): string {
	return `home/${kind}/${id}.${extension}`;
}

/** Only keys this feature made: home/video/<uuid>.<mp4|m4v|mov>. */
export function isHeroVideoKey(key: string): boolean {
	return /^home\/video\/[0-9a-f-]{36}\.(mp4|m4v|mov)$/.test(key);
}

export function heroVideoType(key: string): string | null {
	return HERO_VIDEO_TYPES[ext(key)] ?? null;
}

/** Days / hours / minutes until the service, or null once it's started. */
export function countdownParts(
	target: Date,
	now: Date,
): { days: number; hours: number; minutes: number } | null {
	const ms = target.getTime() - now.getTime();
	if (ms <= 0) return null;
	const mins = Math.ceil(ms / 60000);
	return {
		days: Math.floor(mins / 1440),
		hours: Math.floor((mins % 1440) / 60),
		minutes: mins % 60,
	};
}

/** Service still counts as "on now" for this long after it starts. */
export const LIVE_WINDOW_MS = 90 * 60 * 1000;

/**
 * The next regular Sunday service (or today's, while it's on), for when no
 * service plan has been made yet. `toUtc` turns "YYYY-MM-DDTHH:mm" church
 * time into a Date (fromCampusLocal).
 */
export function nextSundayService(
	now: Date,
	timezone: string,
	at: { hour: number; minute: number },
	toUtc: (local: string, timezone: string) => Date,
): Date {
	const pad = (n: number) => String(n).padStart(2, "0");
	const today = dayKey(now, timezone);
	const base = new Date(`${today}T12:00:00Z`);
	const weekday = base.getUTCDay();
	for (const extra of [0, 7]) {
		const d = new Date(base);
		d.setUTCDate(d.getUTCDate() + ((7 - weekday) % 7) + extra);
		const start = toUtc(
			`${d.toISOString().slice(0, 10)}T${pad(at.hour)}:${pad(at.minute)}`,
			timezone,
		);
		if (start.getTime() + LIVE_WINDOW_MS > now.getTime()) return start;
	}
	throw new Error("unreachable");
}

function dayKey(d: Date, timezone: string): string {
	return d.toLocaleDateString("en-CA", { timeZone: timezone });
}

function daysApart(a: Date, b: Date, timezone: string): number {
	const ka = new Date(`${dayKey(a, timezone)}T12:00:00Z`).getTime();
	const kb = new Date(`${dayKey(b, timezone)}T12:00:00Z`).getTime();
	return Math.round((kb - ka) / 86400000);
}

/** "Today", "Tomorrow", "Short weekday" within a week, else "Mon, Dec 29". */
export function dayShort(d: Date, now: Date, timezone: string): string {
	const gap = daysApart(now, d, timezone);
	if (gap === 0) return "Today";
	if (gap === 1) return "Tomorrow";
	if (gap > 1 && gap < 7) {
		return d.toLocaleDateString("en-US", {
			weekday: "short",
			timeZone: timezone,
		});
	}
	return d.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
		timeZone: timezone,
	});
}

/** The Sunday card's top line: "Today", "This Sunday · Dec 21", "Next Sunday · Dec 28". */
export function serviceDayLabel(
	startsAt: Date,
	now: Date,
	timezone: string,
): string {
	const gap = daysApart(now, startsAt, timezone);
	if (gap === 0) return "Today";
	if (gap === 1) return "Tomorrow";
	const weekday = startsAt.toLocaleDateString("en-US", {
		weekday: "long",
		timeZone: timezone,
	});
	const date = startsAt.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: timezone,
	});
	const lead =
		gap < 7 ? `This ${weekday}` : gap < 14 ? `Next ${weekday}` : weekday;
	return `${lead} · ${date}`;
}

export function serviceTime(startsAt: Date, timezone: string): string {
	return startsAt.toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		timeZone: timezone,
	});
}

export type WeekItem = {
	key: string;
	kind: "serving" | "group" | "signup";
	/** Coral (a change), sun (sign-up), teal (serving), sage (group). */
	tone: "coral" | "sun" | "teal" | "sage";
	title: string;
	detail: string;
	at: Date;
	href: string;
	/** Serving not yet answered: show Accept. */
	acceptId?: string;
	planId?: string;
};

/** Items from now (or earlier today) through the next 7 days, in order. */
export function weekItems(
	items: WeekItem[],
	now: Date,
	timezone: string,
	days = 7,
): WeekItem[] {
	return items
		.filter((i) => {
			const gap = daysApart(now, i.at, timezone);
			return gap >= 0 && gap < days;
		})
		.sort(
			(a, b) => a.at.getTime() - b.at.getTime() || a.key.localeCompare(b.key),
		);
}
