import { describe, expect, it } from "vitest";
import {
	classifyVideo,
	cleanTopics,
	isFinished,
	isSameMessage,
	matchesSearch,
	partOrder,
	percentWatched,
	resumeAt,
	sermonTitle,
	visibleIds,
} from "../sermon-rules";

const d = (s: string) => new Date(`${s}T12:00:00Z`);

describe("classifyVideo", () => {
	it("keeps messages, drops livestreams and Shorts", () => {
		expect(classifyVideo({ title: "The Table | pt 5" })).toBe("message");
		expect(classifyVideo({ title: "Unto us a child is born" })).toBe("message");
		expect(classifyVideo({ title: "Heart City Live | 10AM" })).toBe(
			"livestream",
		);
		expect(classifyVideo({ title: "Sunday Livestream" })).toBe("livestream");
		expect(classifyVideo({ title: "Live service | Dec 7" })).toBe("livestream");
		expect(classifyVideo({ title: "Grace #shorts" })).toBe("short");
		expect(classifyVideo({ title: "Grace", short: true })).toBe("short");
		// "Live" as an ordinary word in a sermon title stays a message.
		expect(classifyVideo({ title: "Live Like Jesus pt 2" })).toBe("message");
	});
});

describe("isSameMessage", () => {
	it("matches the same title within two weeks, any case or spacing", () => {
		const a = { title: "The Table | pt 5", publishedAt: d("2026-12-07") };
		expect(
			isSameMessage(a, {
				title: "the table |  PT 5",
				publishedAt: d("2026-12-08"),
			}),
		).toBe(true);
		expect(
			isSameMessage(a, {
				title: "The Table | pt 5",
				publishedAt: d("2027-01-30"),
			}),
		).toBe(false);
		expect(
			isSameMessage(a, {
				title: "The Table | pt 4",
				publishedAt: d("2026-12-07"),
			}),
		).toBe(false);
	});
});

describe("visibleIds", () => {
	const items = [
		{ id: "t3", seriesId: "table", publishedAt: d("2026-12-07") },
		{ id: "x", seriesId: null, publishedAt: d("2026-12-14") },
		{ id: "t1", seriesId: "table", publishedAt: d("2026-11-09") },
		{ id: "c10", seriesId: "culture", publishedAt: d("2026-11-02") },
		{ id: "c1", seriesId: "culture", publishedAt: d("2026-08-01") },
		{ id: "old", seriesId: null, publishedAt: d("2026-06-01") },
		{ id: "o1", seriesId: "older", publishedAt: d("2026-05-01") },
	];
	it("shows the newest N series and singles from the same stretch", () => {
		expect([...visibleIds(items, 1)].sort()).toEqual(["t1", "t3", "x"]);
		expect([...visibleIds(items, 2)].sort()).toEqual([
			"c1",
			"c10",
			"t1",
			"t3",
			"x",
		]);
	});
	it("0 shows everything", () => {
		expect(visibleIds(items, 0).size).toBe(items.length);
	});
	it("no series yet: the newest dozen", () => {
		const singles = Array.from({ length: 15 }, (_, i) => ({
			id: `s${i}`,
			seriesId: null,
			publishedAt: new Date(2026, 0, i + 1),
		}));
		expect(visibleIds(singles, 4).size).toBe(12);
		expect(visibleIds(singles, 4).has("s14")).toBe(true);
	});
});

describe("progress", () => {
	it("finished near the end", () => {
		expect(isFinished(2400, 2500)).toBe(true);
		expect(isFinished(1200, 2500)).toBe(false);
		expect(isFinished(100, 0)).toBe(false);
	});
	it("resumes a little before where you stopped", () => {
		expect(resumeAt(null)).toBe(0);
		expect(resumeAt({ seconds: 20, finishedAt: null })).toBe(0);
		expect(resumeAt({ seconds: 600, finishedAt: null })).toBe(595);
		expect(resumeAt({ seconds: 600, finishedAt: new Date() })).toBe(0);
	});
	it("percent is 2–100", () => {
		expect(percentWatched(1, 1000)).toBe(2);
		expect(percentWatched(500, 1000)).toBe(50);
		expect(percentWatched(5000, 1000)).toBe(100);
	});
});

describe("display + edits", () => {
	it("title: leader's own, else tidied YouTube title", () => {
		expect(sermonTitle({ title: null, youtubeTitle: "The Table | pt 5" })).toBe(
			"The Table, pt 5",
		);
		expect(sermonTitle({ title: "  A New Name ", youtubeTitle: "x" })).toBe(
			"A New Name",
		);
	});
	it("parts in order", () => {
		const out = partOrder([
			{ part: 3, publishedAt: d("2026-11-23") },
			{ part: 1, publishedAt: d("2026-11-09") },
			{ part: null, publishedAt: d("2026-11-16") },
		]);
		expect(out.map((x) => x.part)).toEqual([1, null, 3]);
	});
	it("cleans topics", () => {
		expect(cleanTopics("faith, Family ,faith,, prayer")).toEqual([
			"Faith",
			"Family",
			"Prayer",
		]);
		expect(
			cleanTopics(Array.from({ length: 12 }, (_, i) => `t${i}`)),
		).toHaveLength(8);
	});
	it("search matches every word across fields", () => {
		const s = {
			title: "The Table, pt 5",
			series: "The Table",
			speaker: "Pastor Ryan",
			passage: "Luke 22",
			topics: ["Communion"],
		};
		expect(matchesSearch(s, "table ryan")).toBe(true);
		expect(matchesSearch(s, "luke")).toBe(true);
		expect(matchesSearch(s, "colby")).toBe(false);
		expect(matchesSearch(s, "  ")).toBe(false);
	});
});
