// iCalendar (RFC 5545) builder for the public feed and "Add to calendar"
// (docs/07 § 32). Pure; unit-tested.

import { addDays, dayOf } from "@/modules/calendar/grid";

export type IcsEvent = {
	id: string;
	name: string;
	startsAt: Date;
	endsAt: Date | null;
	allDay: boolean;
	location: string | null;
	description: string | null;
	/** Public page for the event. */
	url: string;
	updatedAt: Date;
};

export type IcsCalendar = {
	name: string;
	/** Church time zone, for all-day dates and the calendar's hint. */
	tz: string;
	events: IcsEvent[];
	now: Date;
};

const UID_DOMAIN = "heartcitychurch.net";

/** Escape TEXT values: backslash, semicolon, comma, newlines. */
export function escapeText(v: string): string {
	return v
		.replace(/\\/g, "\\\\")
		.replace(/;/g, "\\;")
		.replace(/,/g, "\\,")
		.replace(/\r\n|\r|\n/g, "\\n");
}

/** Fold lines longer than 75 octets (UTF-8), never splitting a character. */
export function foldLine(line: string): string {
	const enc = new TextEncoder();
	if (enc.encode(line).length <= 75) return line;
	const parts: string[] = [];
	let cur = "";
	let size = 0;
	let limit = 75;
	for (const ch of line) {
		const n = enc.encode(ch).length;
		if (size + n > limit) {
			parts.push(cur);
			cur = "";
			size = 0;
			limit = 74; // continuation lines start with a space
		}
		cur += ch;
		size += n;
	}
	parts.push(cur);
	return parts.join("\r\n ");
}

/** 20270116T150000Z */
export function utcStamp(d: Date): string {
	return d
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d{3}Z$/, "Z");
}

const dateValue = (ymd: string) => ymd.replace(/-/g, "");

function eventLines(e: IcsEvent, tz: string, now: Date): string[] {
	const lines = [
		"BEGIN:VEVENT",
		`UID:${e.id}@${UID_DOMAIN}`,
		`DTSTAMP:${utcStamp(now)}`,
		`LAST-MODIFIED:${utcStamp(e.updatedAt)}`,
	];
	if (e.allDay) {
		const first = dayOf(e.startsAt, tz);
		// Stored ends are exclusive (midnight after the last day).
		const last = e.endsAt ? dayOf(new Date(e.endsAt.getTime() - 1), tz) : first;
		lines.push(
			`DTSTART;VALUE=DATE:${dateValue(first)}`,
			`DTEND;VALUE=DATE:${dateValue(addDays(last < first ? first : last, 1))}`,
		);
	} else {
		// No end time: an hour, as for room bookings.
		const end = e.endsAt ?? new Date(e.startsAt.getTime() + 3600_000);
		lines.push(`DTSTART:${utcStamp(e.startsAt)}`, `DTEND:${utcStamp(end)}`);
	}
	lines.push(`SUMMARY:${escapeText(e.name)}`);
	if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
	const desc = [e.description, e.url].filter(Boolean).join("\n\n");
	if (desc) lines.push(`DESCRIPTION:${escapeText(desc)}`);
	lines.push(`URL:${e.url}`, "END:VEVENT");
	return lines;
}

export function buildIcs(c: IcsCalendar): string {
	const lines = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Heart City Church//Calendar//EN",
		"CALSCALE:GREGORIAN",
		"METHOD:PUBLISH",
		`X-WR-CALNAME:${escapeText(c.name)}`,
		`X-WR-TIMEZONE:${c.tz}`,
		"REFRESH-INTERVAL;VALUE=DURATION:PT1H",
		"X-PUBLISHED-TTL:PT1H",
		...c.events.flatMap((e) => eventLines(e, c.tz, c.now)),
		"END:VCALENDAR",
	];
	return `${lines.map(foldLine).join("\r\n")}\r\n`;
}

/** Safe file name: "Family Picnic" → "family-picnic". */
export function slugify(name: string): string {
	return (
		name
			.toLowerCase()
			.normalize("NFKD")
			.replace(/[^\w\s-]/g, "")
			.trim()
			.replace(/[\s_]+/g, "-")
			.replace(/-+/g, "-")
			.slice(0, 60) || "event"
	);
}
