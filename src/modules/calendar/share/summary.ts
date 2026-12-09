// What a month's share image lists: one line per event, with repeats of
// the same event folded into "Every Sunday · 10 AM". Pure; unit-tested.

import { formatInCampusTz } from "@/lib/date/campus-tz";
import { dayOf, daysCovered, type Span, weekday } from "../grid";
import { describeTiming } from "../timing";

export type ShareEvent = Span & { name: string; color: string };

export type SummaryLine = {
	name: string;
	color: string;
	/** Short "when": "Every Sunday · 10 AM", "Jan 3–24", "Sat · Jan 16". */
	when: string;
	/** Extra detail: "Jan 3 · 10 · 17 · 24 · 31", "9–10:30 AM". */
	detail: string;
	first: Date;
};

const WEEKDAYS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
];

export function shortTime(t: string) {
	// "10:00 AM" → "10 AM"; "7:00 – 8:30 PM" → "7–8:30 PM"
	return t.replace(/:00(?=\s|$| –)/g, "").replace(/ – /g, "–");
}

function weekdayOf(d: Date, tz: string) {
	return weekday(dayOf(d, tz));
}

function monthDay(d: Date, tz: string) {
	return formatInCampusTz(d, tz, "date").replace(/, \d{4}$/, "");
}

export function summarizeMonth(
	events: ShareEvent[],
	tz: string,
	max = 6,
): SummaryLine[] {
	const groups = new Map<string, ShareEvent[]>();
	for (const e of [...events].sort(
		(a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
	)) {
		const key = `${e.name.trim().toLowerCase()}|${e.color}`;
		groups.set(key, [...(groups.get(key) ?? []), e]);
	}
	const lines: SummaryLine[] = [];
	for (const list of groups.values()) {
		const e = list[0];
		const time = e.allDay ? "" : shortTime(describeTiming(e, tz));
		if (list.length > 1) {
			// Same weekday and same start time every time → "Every Sunday".
			const slots = new Set(
				list.map(
					(x) =>
						`${weekdayOf(x.startsAt, tz)} ${formatInCampusTz(x.startsAt, tz, "time")}`,
				),
			);
			const days = list.map((x) => Number(dayOf(x.startsAt, tz).slice(8)));
			const month = monthDay(e.startsAt, tz).split(" ")[0];
			const dates = `${month} ${days.join(" · ")}`;
			if (slots.size === 1) {
				lines.push({
					name: e.name,
					color: e.color,
					when: `Every ${WEEKDAYS[weekdayOf(e.startsAt, tz)]}${time ? ` · ${time}` : ""}`,
					detail: dates,
					first: e.startsAt,
				});
			} else {
				lines.push({
					name: e.name,
					color: e.color,
					when: `${list.length} dates`,
					detail: dates,
					first: e.startsAt,
				});
			}
			continue;
		}
		const covered = daysCovered(e, tz);
		const weekday = WEEKDAYS[
			new Date(`${covered[0]}T12:00Z`).getUTCDay()
		].slice(0, 3);
		if (covered.length > 1) {
			const a = monthDay(e.startsAt, tz);
			const lastDate = new Date(`${covered[covered.length - 1]}T12:00Z`);
			const b = lastDate.toLocaleDateString("en-US", {
				month: "short",
				day: "numeric",
				timeZone: "UTC",
			});
			const range =
				a.split(" ")[0] === b.split(" ")[0]
					? `${a}–${b.split(" ")[1]}`
					: `${a} – ${b}`;
			lines.push({
				name: e.name,
				color: e.color,
				when: range,
				detail: time || "All days",
				first: e.startsAt,
			});
		} else {
			lines.push({
				name: e.name,
				color: e.color,
				when: `${weekday} · ${monthDay(e.startsAt, tz)}`,
				detail: time || "All day",
				first: e.startsAt,
			});
		}
	}
	// Repeating events first (they anchor the month), then by date.
	return lines
		.sort(
			(a, b) =>
				Number(b.when.startsWith("Every")) -
					Number(a.when.startsWith("Every")) ||
				a.first.getTime() - b.first.getTime(),
		)
		.slice(0, max);
}
