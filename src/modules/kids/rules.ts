// Pure rules for the kids take-home lessons (docs/07 § 139). No I/O.
//
// A week runs Sunday to the next Saturday. Dates are plain "YYYY-MM-DD"
// strings in church time; the database stores the Sunday as a DATE.

import { RESOURCE_TYPES } from "@/modules/groups/resources-rules";

const DAY = 86_400_000;
const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

function parseYmd(ymd: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
	if (!m) return null;
	const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
	return d.getUTCMonth() === +m[2] - 1 ? d : null;
}

export function ymdOf(d: Date): string {
	return d.toISOString().slice(0, 10);
}

/** Today's date ("YYYY-MM-DD") in the church's time zone. */
export function todayIn(timezone: string, now = new Date()): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(now);
}

/** The Sunday on or before a date. Null for a bad date. */
export function sundayOf(ymd: string): string | null {
	const d = parseYmd(ymd);
	if (!d) return null;
	return ymdOf(new Date(d.getTime() - d.getUTCDay() * DAY));
}

/** Move a Sunday by whole weeks. */
export function addWeeks(sunday: string, weeks: number): string {
	const d = parseYmd(sunday);
	if (!d) return sunday;
	return ymdOf(new Date(d.getTime() + weeks * 7 * DAY));
}

/** "Dec 27 – Jan 2" (and the year when it isn't this year's). */
export function weekRangeLabel(sunday: string, thisYear?: number): string {
	const start = parseYmd(sunday);
	if (!start) return sunday;
	const end = new Date(start.getTime() + 6 * DAY);
	const fmt = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
	const year = end.getUTCFullYear();
	const tail = thisYear !== undefined && year !== thisYear ? `, ${year}` : "";
	return `${fmt(start)} – ${fmt(end)}${tail}`;
}

export type WeekStatus = "draft" | "scheduled" | "showing";

/**
 * Draft = not ready. Scheduled = ready but its Sunday hasn't come.
 * Showing = parents can see it.
 */
export function weekStatus(
	ready: boolean,
	weekOf: string,
	today: string,
): WeekStatus {
	if (!ready) return "draft";
	return weekOf <= today ? "showing" : "scheduled";
}

export const STATUS_LABEL: Record<WeekStatus, string> = {
	draft: "Draft",
	scheduled: "Ready — shows on its Sunday",
	showing: "Parents can see it",
};

/** Which week is "this week" for a parent today. */
export function isThisWeek(weekOf: string, today: string): boolean {
	return sundayOf(today) === weekOf;
}

// ─── Files ──────────────────────────────────────────────────────────────────

/** Group resource types plus short videos. */
export const KIDS_TYPES: Record<string, string> = {
	...RESOURCE_TYPES,
	mp4: "video/mp4",
	mov: "video/quicktime",
	m4v: "video/x-m4v",
};

export const MAX_KIDS_BYTES = 100 * 1024 * 1024;

export const KIDS_ACCEPT = Object.keys(KIDS_TYPES)
	.map((e) => `.${e}`)
	.join(",");

export function extOf(fileName: string): string {
	const m = /\.([a-z0-9]{1,8})$/i.exec(fileName.trim());
	return m ? m[1].toLowerCase() : "";
}

export function checkKidsFile(
	fileName: string,
	size: number,
):
	| { ok: true; ext: string; contentType: string }
	| { ok: false; message: string } {
	const ext = extOf(fileName);
	const contentType = KIDS_TYPES[ext];
	if (!contentType) {
		return {
			ok: false,
			message:
				"That kind of file can't be added. Try a PDF, picture, Word, PowerPoint, audio or MP4 video.",
		};
	}
	if (!Number.isInteger(size) || size <= 0) {
		return { ok: false, message: "That file is empty." };
	}
	if (size > MAX_KIDS_BYTES) {
		return { ok: false, message: "Files can be up to 100 MB." };
	}
	return { ok: true, ext, contentType };
}

export function kidsKey(weekId: string, id: string, ext: string): string {
	return `kids/${weekId}/${id}.${ext}`;
}

export function isKeyForWeek(key: string, weekId: string): boolean {
	const prefix = `kids/${weekId}/`;
	return (
		key.startsWith(prefix) &&
		/^[a-z0-9-]+\.[a-z0-9]{1,8}$/i.test(key.slice(prefix.length))
	);
}

/** What a file is, for its icon and how it opens. */
export function fileKind(
	contentType: string | null,
): "pdf" | "image" | "video" | "audio" | "doc" {
	if (!contentType) return "doc";
	if (contentType === "application/pdf") return "pdf";
	if (contentType.startsWith("image/")) return "image";
	if (contentType.startsWith("video/")) return "video";
	if (contentType.startsWith("audio/")) return "audio";
	return "doc";
}

// ─── Links ──────────────────────────────────────────────────────────────────

/** A YouTube video id from a watch / share / Shorts link, else null. */
export function youTubeId(url: string): string | null {
	let u: URL;
	try {
		u = new URL(url);
	} catch {
		return null;
	}
	const host = u.hostname.replace(/^www\.|^m\./, "");
	let id: string | null = null;
	if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0] ?? null;
	else if (host === "youtube.com" || host === "youtube-nocookie.com") {
		if (u.pathname === "/watch") id = u.searchParams.get("v");
		else {
			const m = /^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(u.pathname);
			id = m ? m[1] : null;
		}
	}
	return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** Only http(s) links are kept. */
export function cleanLink(url: string): string | null {
	const t = url.trim();
	try {
		const u = new URL(t);
		return u.protocol === "https:" || u.protocol === "http:"
			? u.toString()
			: null;
	} catch {
		return null;
	}
}

/** Paragraphs from the parents' notes: blank lines split them. */
export function paragraphs(body: string): string[] {
	return body
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter(Boolean);
}
