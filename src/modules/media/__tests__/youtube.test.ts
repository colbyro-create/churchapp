import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	decodeXml,
	dedupeByTitle,
	groupBySeries,
	isVideoId,
	livestreamsPlaylistId,
	parsePlaylistPage,
	parseYouTubeFeed,
	seriesOf,
	uploadsPlaylistId,
	videosOnlyPlaylistId,
} from "../youtube";

// A real copy of the church channel's feed (Dec 10, 2026).
const FEED = readFileSync(join(__dirname, "feed.fixture.xml"), "utf8");

describe("parseYouTubeFeed", () => {
	it("reads every video, newest first, skipping the channel's own title", () => {
		const videos = parseYouTubeFeed(FEED);
		expect(videos).toHaveLength(15);
		expect(videos[0]).toMatchObject({
			id: "RK5AVjD05hc",
			title: "The Table | pt 5",
			series: "The Table",
			thumbnail: "https://i.ytimg.com/vi/RK5AVjD05hc/hqdefault.jpg",
			description: "Thank you for joining Heart City Church this morning!",
		});
		expect(videos[0].publishedAt.toISOString()).toBe(
			"2026-12-07T13:15:09.000Z",
		);
		for (let i = 1; i < videos.length; i++) {
			expect(videos[i - 1].publishedAt >= videos[i].publishedAt).toBe(true);
		}
	});

	it("skips broken entries and decodes text", () => {
		const xml = `<feed>
			<entry><yt:videoId>bad id!</yt:videoId><title>X</title><published>2026-01-01T00:00:00Z</published></entry>
			<entry><yt:videoId>abcdefghijk</yt:videoId><title>No date</title></entry>
			<entry><yt:videoId>ABCDEFGHIJK</yt:videoId><title>Faith &amp; Hope | pt 1</title><published>2026-01-02T00:00:00Z</published></entry>
		</feed>`;
		const videos = parseYouTubeFeed(xml);
		expect(videos.map((v) => v.id)).toEqual(["ABCDEFGHIJK"]);
		expect(videos[0].title).toBe("Faith & Hope | pt 1");
		expect(videos[0].series).toBe("Faith & Hope");
		expect(videos[0].description).toBe("");
	});

	it("returns nothing for junk", () => {
		expect(parseYouTubeFeed("")).toEqual([]);
		expect(parseYouTubeFeed("<html>oops</html>")).toEqual([]);
	});
});

describe("seriesOf", () => {
	it("finds the series in the church's title styles", () => {
		expect(seriesOf("The Table | pt 5")).toBe("The Table");
		expect(seriesOf("The Table | Pt 4")).toBe("The Table");
		expect(seriesOf("The Table pt 1")).toBe("The Table");
		expect(seriesOf("Culture setters pt 10 | Excellence")).toBe(
			"Culture Setters",
		);
		expect(seriesOf("Culture Setters pt 7 | Unity pt 1")).toBe(
			"Culture Setters",
		);
		expect(seriesOf("Easter | Risen")).toBe("Easter");
		expect(seriesOf("Christmas Eve 2026")).toBeNull();
	});
});

describe("dedupeByTitle and groupBySeries", () => {
	it("keeps the newest copy of a message posted twice", () => {
		const videos = dedupeByTitle(parseYouTubeFeed(FEED));
		const table5 = videos.filter((v) => /table \| pt 5/i.test(v.title));
		expect(table5).toHaveLength(1);
		expect(table5[0].id).toBe("RK5AVjD05hc");
		// Dated by the first upload (Sunday morning), not the re-uploads.
		expect(table5[0].publishedAt.toISOString()).toBe(
			"2026-12-06T15:33:50.000Z",
		);
	});

	it("groups by series, newest series first", () => {
		const groups = groupBySeries(dedupeByTitle(parseYouTubeFeed(FEED)));
		expect(groups.map((g) => g.series)).toEqual([
			"The Table",
			"Culture Setters",
		]);
	});
});

describe("helpers", () => {
	it("checks video ids", () => {
		expect(isVideoId("RK5AVjD05hc")).toBe(true);
		expect(isVideoId("short")).toBe(false);
		expect(isVideoId("RK5AVjD05hc/../x")).toBe(false);
	});
	it("decodes XML entities", () => {
		expect(decodeXml("a &amp; b &lt;3 &#39;hi&#39; &#x2014;")).toBe(
			"a & b <3 'hi' —",
		);
		expect(decodeXml("&bogus; &#0;")).toBe("&bogus; &#0;");
	});
});

describe("YouTube Data API pages", () => {
	it("finds the uploads playlist", () => {
		expect(uploadsPlaylistId("UC-I0bKTZ2gvvHpTj89P9jVg")).toBe(
			"UU-I0bKTZ2gvvHpTj89P9jVg",
		);
		expect(videosOnlyPlaylistId("UC-I0bKTZ2gvvHpTj89P9jVg")).toBe(
			"UULF-I0bKTZ2gvvHpTj89P9jVg",
		);
		expect(livestreamsPlaylistId("UC-I0bKTZ2gvvHpTj89P9jVg")).toBe(
			"UULV-I0bKTZ2gvvHpTj89P9jVg",
		);
	});
	it("parses a page, skipping private, deleted and bad rows", () => {
		const page = parsePlaylistPage({
			nextPageToken: "abc",
			items: [
				{
					snippet: {
						title: "The Table | pt 1",
						description: "d",
						publishedAt: "2026-11-02T00:00:00Z",
					},
					contentDetails: {
						videoId: "AAAAAAAAAAA",
						videoPublishedAt: "2026-11-01T15:00:00Z",
					},
				},
				{
					snippet: { title: "Private video" },
					contentDetails: {
						videoId: "BBBBBBBBBBB",
						videoPublishedAt: "2026-11-01T15:00:00Z",
					},
				},
				{
					snippet: { title: "Bad id" },
					contentDetails: {
						videoId: "x",
						videoPublishedAt: "2026-11-01T15:00:00Z",
					},
				},
				{
					snippet: { title: "No date" },
					contentDetails: { videoId: "CCCCCCCCCCC" },
				},
			],
		});
		expect(page.next).toBe("abc");
		expect(page.videos).toHaveLength(1);
		expect(page.videos[0]).toMatchObject({
			id: "AAAAAAAAAAA",
			series: "The Table",
			publishedAt: new Date("2026-11-01T15:00:00Z"),
		});
		expect(parsePlaylistPage(null)).toEqual({ videos: [], next: null });
	});
});
