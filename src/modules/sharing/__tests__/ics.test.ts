import { describe, expect, it } from "vitest";
import { buildIcs, escapeText, foldLine, slugify, utcStamp } from "../ics";

const tz = "America/Chicago";
const now = new Date("2026-12-09T15:00:00Z");
const base = {
	location: null,
	description: null,
	url: "https://leaders.heartcitychurch.net/events/e1",
	updatedAt: new Date("2026-12-01T12:00:00Z"),
};

describe("escapeText", () => {
	it("escapes commas, semicolons, backslashes and newlines", () => {
		expect(escapeText("Tacos, coffee; a\\b\nnext")).toBe(
			"Tacos\\, coffee\\; a\\\\b\\nnext",
		);
	});
});

describe("foldLine", () => {
	it("leaves short lines alone", () => {
		expect(foldLine("SUMMARY:Hi")).toBe("SUMMARY:Hi");
	});
	it("folds at 75 octets without splitting characters", () => {
		const line = `DESCRIPTION:${"é".repeat(100)}`;
		const parts = foldLine(line).split("\r\n");
		expect(parts.length).toBeGreaterThan(1);
		const enc = new TextEncoder();
		for (const p of parts) expect(enc.encode(p).length).toBeLessThanOrEqual(75);
		expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
		expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
	});
});

describe("buildIcs", () => {
	it("writes timed events in UTC, with an hour when there's no end", () => {
		const out = buildIcs({
			name: "Heart City Church",
			tz,
			now,
			events: [
				{
					...base,
					id: "e1",
					name: "Men's Breakfast",
					startsAt: new Date("2027-01-16T15:00:00Z"),
					endsAt: null,
					allDay: false,
					location: "Fellowship Hall",
					description: "Tacos, coffee",
				},
			],
		});
		expect(out.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
		expect(out.endsWith("END:VCALENDAR\r\n")).toBe(true);
		expect(out).toContain("UID:e1@heartcitychurch.net");
		expect(out).toContain("DTSTART:20270116T150000Z");
		expect(out).toContain("DTEND:20270116T160000Z");
		expect(out).toContain("SUMMARY:Men's Breakfast");
		expect(out).toContain("LOCATION:Fellowship Hall");
		expect(out).toContain("DTSTAMP:20261209T150000Z");
		expect(out.replace(/\r\n /g, "")).toContain(
			"DESCRIPTION:Tacos\\, coffee\\n\\nhttps://leaders.heartcitychurch.net/events/e1",
		);
	});

	it("writes all-day events as local dates with an exclusive end", () => {
		const out = buildIcs({
			name: "Church",
			tz,
			now,
			events: [
				{
					...base,
					id: "fast",
					name: "21 Days of Prayer",
					// Jan 3 – Jan 24 local, stored as midnight → midnight after.
					startsAt: new Date("2027-01-03T06:00:00Z"),
					endsAt: new Date("2027-01-25T06:00:00Z"),
					allDay: true,
				},
				{
					...base,
					id: "one",
					name: "One day",
					startsAt: new Date("2027-01-10T06:00:00Z"),
					endsAt: null,
					allDay: true,
				},
			],
		});
		expect(out).toContain("DTSTART;VALUE=DATE:20270103");
		expect(out).toContain("DTEND;VALUE=DATE:20270125");
		expect(out).toContain("DTSTART;VALUE=DATE:20270110");
		expect(out).toContain("DTEND;VALUE=DATE:20270111");
	});

	it("uses CRLF everywhere", () => {
		const out = buildIcs({ name: "x", tz, now, events: [] });
		expect(out.replace(/\r\n/g, "")).not.toMatch(/\n|\r/);
	});
});

describe("helpers", () => {
	it("utcStamp", () => {
		expect(utcStamp(new Date("2027-01-02T03:04:05.678Z"))).toBe(
			"20270102T030405Z",
		);
	});
	it("slugify", () => {
		expect(slugify("Contend Men's Breakfast!")).toBe("contend-mens-breakfast");
		expect(slugify("???")).toBe("event");
	});
});
