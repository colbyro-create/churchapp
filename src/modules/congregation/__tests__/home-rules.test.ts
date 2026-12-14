import { describe, expect, it } from "vitest";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import {
	checkHeroVideo,
	countdownParts,
	dayShort,
	heroKey,
	heroVideoType,
	isHeroVideoKey,
	MAX_HERO_VIDEO_BYTES,
	nextSundayService,
	serviceDayLabel,
	type WeekItem,
	weekItems,
} from "../home-rules";

const TZ = "America/Chicago";
// Wednesday Dec 16 2026, 9:00 AM Central.
const NOW = new Date("2026-12-16T15:00:00Z");

describe("checkHeroVideo", () => {
	it("allows mp4 / m4v / mov under the limit", () => {
		expect(checkHeroVideo("clip.MP4", 1000)).toEqual({
			ok: true,
			ext: "mp4",
			contentType: "video/mp4",
		});
		expect(checkHeroVideo("a.mov", 5)).toMatchObject({
			ok: true,
			contentType: "video/quicktime",
		});
		expect(checkHeroVideo("a.m4v", 5)).toMatchObject({ ok: true });
	});
	it("refuses other types, empty and too-big files", () => {
		expect(checkHeroVideo("a.gif", 10).ok).toBe(false);
		expect(checkHeroVideo("noext", 10).ok).toBe(false);
		expect(checkHeroVideo("a.mp4", 0).ok).toBe(false);
		expect(checkHeroVideo("a.mp4", MAX_HERO_VIDEO_BYTES + 1).ok).toBe(false);
	});
});

describe("hero keys", () => {
	const id = "123e4567-e89b-12d3-a456-426614174000";
	it("only accepts keys this feature makes", () => {
		expect(isHeroVideoKey(heroKey("video", id, "mp4"))).toBe(true);
		expect(isHeroVideoKey(heroKey("photo", id, "jpg"))).toBe(false);
		expect(isHeroVideoKey(`home/video/${id}.exe`)).toBe(false);
		expect(isHeroVideoKey(`../home/video/${id}.mp4`)).toBe(false);
		expect(isHeroVideoKey("home/video/abc.mp4")).toBe(false);
	});
	it("knows the content type", () => {
		expect(heroVideoType(`home/video/${id}.mov`)).toBe("video/quicktime");
		expect(heroVideoType("x.txt")).toBeNull();
	});
});

describe("countdownParts", () => {
	it("splits the time left", () => {
		const target = new Date(NOW.getTime() + ((2 * 24 + 3) * 60 + 5) * 60000);
		expect(countdownParts(target, NOW)).toEqual({
			days: 2,
			hours: 3,
			minutes: 5,
		});
	});
	it("rounds seconds up and stops once started", () => {
		expect(countdownParts(new Date(NOW.getTime() + 1000), NOW)).toEqual({
			days: 0,
			hours: 0,
			minutes: 1,
		});
		expect(countdownParts(NOW, NOW)).toBeNull();
	});
});

describe("day labels (Central time)", () => {
	it("dayShort", () => {
		expect(dayShort(new Date("2026-12-16T23:00:00Z"), NOW, TZ)).toBe("Today");
		// 11 PM Central Wed = Thu in UTC, still today.
		expect(dayShort(new Date("2026-12-17T05:00:00Z"), NOW, TZ)).toBe("Today");
		expect(dayShort(new Date("2026-12-17T15:00:00Z"), NOW, TZ)).toBe(
			"Tomorrow",
		);
		expect(dayShort(new Date("2026-12-20T16:00:00Z"), NOW, TZ)).toBe("Sun");
		expect(dayShort(new Date("2026-12-28T16:00:00Z"), NOW, TZ)).toBe(
			"Mon, Dec 28",
		);
	});
	it("serviceDayLabel", () => {
		expect(serviceDayLabel(new Date("2026-12-20T16:00:00Z"), NOW, TZ)).toBe(
			"This Sunday · Dec 20",
		);
		expect(serviceDayLabel(new Date("2026-12-27T16:00:00Z"), NOW, TZ)).toBe(
			"Next Sunday · Dec 27",
		);
		expect(serviceDayLabel(new Date("2026-12-16T22:00:00Z"), NOW, TZ)).toBe(
			"Today",
		);
	});
});

describe("weekItems", () => {
	const item = (key: string, at: string): WeekItem => ({
		key,
		kind: "group",
		tone: "sage",
		title: key,
		detail: "",
		at: new Date(at),
		href: "/my",
	});
	it("keeps today through 6 days ahead, in order", () => {
		const out = weekItems(
			[
				item("later", "2026-12-23T15:00:00Z"), // 7 days: out
				item("b", "2026-12-20T16:00:00Z"),
				item("earlier-today", "2026-12-16T13:00:00Z"),
				item("yesterday", "2026-12-15T15:00:00Z"),
				item("a", "2026-12-18T01:00:00Z"),
			],
			NOW,
			TZ,
		);
		expect(out.map((i) => i.key)).toEqual(["earlier-today", "a", "b"]);
	});
});

describe("nextSundayService", () => {
	const at = { hour: 10, minute: 0 };
	const sunday = (now: string) =>
		nextSundayService(new Date(now), TZ, at, fromCampusLocal).toISOString();
	it("finds the coming Sunday at 10 AM Central", () => {
		// Wed Dec 16 → Sun Dec 20, 10 AM CST = 16:00Z.
		expect(sunday("2026-12-16T15:00:00Z")).toBe("2026-12-20T16:00:00.000Z");
		// Saturday night late (already Sunday in UTC) → still Dec 20.
		expect(sunday("2026-12-20T04:56:00Z")).toBe("2026-12-20T16:00:00.000Z");
	});
	it("keeps today's while it's on, then moves to next week", () => {
		expect(sunday("2026-12-20T17:00:00Z")).toBe("2026-12-20T16:00:00.000Z");
		expect(sunday("2026-12-20T18:00:00Z")).toBe("2026-12-27T16:00:00.000Z");
	});
	it("follows daylight saving", () => {
		// Sun Mar 14 2027 is the change day: 10 AM CDT = 15:00Z.
		expect(sunday("2027-03-10T15:00:00Z")).toBe("2027-03-14T15:00:00.000Z");
	});
});
