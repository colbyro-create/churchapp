import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	buildLibrary,
	collectionOf,
	displayTitle,
	findCollection,
	isFullService,
	nextSunday,
	partNumber,
	SERVICES_SLUG,
	SINGLES_SLUG,
	slugify,
	spanText,
} from "../library";
import { dedupeByTitle, parseYouTubeFeed, type Video } from "../youtube";

// A real copy of the church channel's feed (Dec 10, 2026).
const FEED = readFileSync(join(__dirname, "feed.fixture.xml"), "utf8");
const videos = dedupeByTitle(parseYouTubeFeed(FEED));

const v = (id: string, title: string, iso: string, series: string | null) =>
	({
		id,
		title,
		publishedAt: new Date(iso),
		thumbnail: "",
		description: "",
		series,
	}) satisfies Video;

describe("displayTitle", () => {
	it.each([
		["The Table | pt 5", "The Table, pt 5"],
		["The Table pt 1", "The Table, pt 1"],
		["The Table | Pt 4", "The Table, pt 4"],
		[
			"Culture setters pt 10 | Excellence",
			"Culture Setters, pt 10: Excellence",
		],
		["Culture Setters pt 7 | Unity 2", "Culture Setters, pt 7: Unity 2"],
		["Heart City Live | 10AM", "Heart City Live, 10AM"],
		["Unto us a child is born", "Unto us a child is born"],
		["Adapt 5 ways", "Adapt 5 ways"],
	])("%s → %s", (raw, out) => {
		expect(displayTitle(raw)).toBe(out);
	});
});

describe("helpers", () => {
	it("reads part numbers", () => {
		expect(partNumber("The Table | pt 5")).toBe(5);
		expect(partNumber("Part 12: Hope")).toBe(12);
		expect(partNumber("Unto us a child is born")).toBeNull();
	});
	it("spots livestream replays", () => {
		expect(isFullService("Heart City Live | 10AM")).toBe(true);
		expect(isFullService("Christmas livestream")).toBe(true);
		expect(isFullService("The Table | pt 5")).toBe(false);
	});
	it("makes url slugs", () => {
		expect(slugify("Culture Setters")).toBe("culture-setters");
		expect(slugify("!!!")).toBe("series");
	});
	it("finds the coming Sunday", () => {
		expect(nextSunday("2026-12-15")).toBe("2026-12-20"); // Tuesday
		expect(nextSunday("2026-12-20")).toBe("2026-12-20"); // Sunday
		expect(nextSunday("2026-12-19")).toBe("2026-12-20"); // Saturday
	});
	it("writes a date span", () => {
		const tz = "America/Chicago";
		expect(
			spanText(
				new Date("2026-11-09T05:00:00Z"),
				new Date("2026-12-07T05:00:00Z"),
				tz,
			),
		).toBe("Nov 8 – Dec 6");
		const d = new Date("2026-12-14T05:00:00Z");
		expect(spanText(d, d, tz)).toBe("Dec 13");
	});
});

describe("buildLibrary (real feed)", () => {
	const lib = buildLibrary(videos);

	it("series newest first, parts in order 1, 2, 3…", () => {
		expect(lib.series.map((s) => s.name)).toEqual([
			"The Table",
			"Culture Setters",
		]);
		const table = lib.series[0];
		expect(table.videos.map((x) => partNumber(x.title))).toEqual([
			1, 2, 3, 4, 5,
		]);
		expect(table.coverId).toBe(table.videos[0].id);
		expect(table.slug).toBe("the-table");
	});

	it("keeps livestream replays out of series and out of Latest", () => {
		for (const s of lib.series) {
			expect(s.videos.some((x) => isFullService(x.title))).toBe(false);
		}
		expect(lib.latest && isFullService(lib.latest.title)).toBe(false);
	});

	it("finds collections by slug, including the two special ones", () => {
		expect(findCollection(lib, "the-table")?.numbered).toBe(true);
		expect(findCollection(lib, "nope")).toBeNull();
	});
});

describe("buildLibrary (shapes)", () => {
	const lib = buildLibrary([
		v(
			"aaaaaaaaaa1",
			"Heart City Live | 10AM",
			"2026-12-13T16:00:00Z",
			"Heart City Live",
		),
		v("aaaaaaaaaa2", "Unto us a child is born", "2026-12-14T05:00:00Z", null),
		v("aaaaaaaaaa3", "Hope pt 2", "2026-12-07T05:00:00Z", "Hope"),
		v("aaaaaaaaaa4", "Hope pt 1", "2026-11-30T05:00:00Z", "Hope"),
	]);

	it("sorts into latest, series, singles and services", () => {
		expect(lib.latest?.id).toBe("aaaaaaaaaa2");
		expect(lib.singles.map((x) => x.id)).toEqual(["aaaaaaaaaa2"]);
		expect(lib.services.map((x) => x.id)).toEqual(["aaaaaaaaaa1"]);
		expect(lib.series).toHaveLength(1);
		expect(lib.series[0].videos.map((x) => x.id)).toEqual([
			"aaaaaaaaaa4",
			"aaaaaaaaaa3",
		]);
	});

	it("tells a message which collection it sits in", () => {
		expect(collectionOf(lib, "aaaaaaaaaa3")?.slug).toBe("hope");
		expect(collectionOf(lib, "aaaaaaaaaa2")?.slug).toBe(SINGLES_SLUG);
		expect(collectionOf(lib, "aaaaaaaaaa1")?.slug).toBe(SERVICES_SLUG);
		expect(findCollection(lib, SERVICES_SLUG)?.numbered).toBe(false);
	});

	it("a series can't take a special slug", () => {
		const l = buildLibrary([
			v("bbbbbbbbbb1", "Messages pt 1", "2026-12-01T05:00:00Z", "Messages"),
		]);
		expect(l.series[0].slug).toBe("messages-2");
	});
});
