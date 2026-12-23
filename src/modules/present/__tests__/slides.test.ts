import { describe, expect, it } from "vitest";
import {
	bodySlides,
	parseLyrics,
	parseSequence,
	songSlides,
	splitSlides,
} from "../slides";

const AMAZING = `[Verse 1]
Amazing grace! How sweet the sound
That saved a wretch like me!

I once was lost, but now am found;
Was blind, but now I see.

Verse 2
'Twas grace that taught my heart to fear,
And grace my fears relieved;

How precious did that grace appear
The hour I first believed.

chorus:
Praise God`;

describe("parseLyrics", () => {
	it("reads bracket and bare headings, blank lines make slides", () => {
		const s = parseLyrics(AMAZING);
		expect(s.map((x) => x.label)).toEqual(["Verse 1", "Verse 2", "Chorus"]);
		expect(s[0].slides).toHaveLength(2);
		expect(s[0].slides[0]).toBe(
			"Amazing grace! How sweet the sound\nThat saved a wretch like me!",
		);
	});
	it("words before any heading are 'Lyrics'; repeats keep the first", () => {
		const s = parseLyrics("Hello\n\n[Chorus]\nA\n[Chorus]\nB");
		expect(s.map((x) => x.label)).toEqual(["Lyrics", "Chorus"]);
		expect(s[1].slides).toEqual(["A"]);
	});
});

describe("splitSlides", () => {
	it("splits long blocks into pairs of lines", () => {
		expect(splitSlides("1\n2\n3\n4\n5")).toEqual(["1\n2", "3\n4", "5"]);
		expect(splitSlides("1\n2\n3\n4")).toEqual(["1\n2\n3\n4"]);
		expect(splitSlides("\n\n  \n")).toEqual([]);
	});
});

describe("parseSequence / songSlides", () => {
	it("understands short names", () => {
		expect(parseSequence("V1, c, PC, b2; tag")).toEqual([
			"Verse 1",
			"Chorus",
			"Pre-Chorus",
			"Bridge 2",
			"Tag",
		]);
	});
	it("follows the order, repeats parts, and lists missing ones", () => {
		const r = songSlides(AMAZING, "V1, C, V2, C, Bridge");
		expect(r.slides.map((s) => s.label)).toEqual([
			"Verse 1",
			"Verse 1",
			"Chorus",
			"Verse 2",
			"Verse 2",
			"Chorus",
		]);
		expect(r.missing).toEqual(["Bridge"]);
	});
	it("no order = as written; 'Chorus' matches 'Chorus 1'", () => {
		expect(songSlides(AMAZING, "").slides).toHaveLength(5);
		expect(songSlides("[Chorus 1]\nX", "C").slides[0].text).toBe("X");
	});
});

describe("bodySlides", () => {
	it("adds the reference and translation as a caption", () => {
		const s = bodySlides("The LORD is my shepherd;\n\nI shall not want.", {
			reference: "Psalm 23:1",
			translation: "ESV",
		});
		expect(s).toHaveLength(2);
		expect(s[0].caption).toBe("Psalm 23:1 (ESV)");
		expect(bodySlides("x")[0].caption).toBeNull();
	});
});
