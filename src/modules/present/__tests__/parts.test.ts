import { describe, expect, it } from "vitest";
import type { Cue } from "../deck";
import { isPartKey, partJump, partKind, verseNumber } from "../parts";

const song = (labels: string[]): Cue => ({
	id: "s",
	kind: "song",
	title: "Song",
	detail: null,
	slides: labels.map((label, i) => ({ label, text: `t${i}`, caption: null })),
	backdrop: null,
	stageNote: null,
	empty: null,
	credit: null,
	media: null,
	loop: false,
	missingParts: [],
});

describe("song parts", () => {
	it("knows the kind of part", () => {
		expect(partKind("Verse 2")).toBe("verse");
		expect(partKind("Pre-Chorus")).toBe("prechorus");
		expect(partKind("CHORUS 1")).toBe("chorus");
		expect(partKind("Outro")).toBe("ending");
		expect(partKind("Lyrics")).toBe("other");
		expect(partKind(null)).toBe("other");
		expect(verseNumber("Verse 3")).toBe(3);
	});
	const cues = [
		song([
			"Verse 1",
			"Verse 1",
			"Chorus",
			"Chorus",
			"Verse 2",
			"Chorus",
			"Bridge",
			"Ending",
		]),
	];
	it("jumps to the next part of a kind, wrapping", () => {
		expect(partJump(cues, { cue: 0, slide: 0 }, "c")).toEqual({
			cue: 0,
			slide: 2,
		});
		expect(partJump(cues, { cue: 0, slide: 3 }, "C")).toEqual({
			cue: 0,
			slide: 5,
		});
		expect(partJump(cues, { cue: 0, slide: 6 }, "c")).toEqual({
			cue: 0,
			slide: 2,
		});
		expect(partJump(cues, { cue: 0, slide: 1 }, "v")).toEqual({
			cue: 0,
			slide: 4,
		});
		expect(partJump(cues, { cue: 0, slide: 0 }, "b")).toEqual({
			cue: 0,
			slide: 6,
		});
		expect(partJump(cues, { cue: 0, slide: 0 }, "2")).toEqual({
			cue: 0,
			slide: 4,
		});
	});
	it("ignores keys with no such part", () => {
		expect(partJump(cues, { cue: 0, slide: 0 }, "p")).toBeNull();
		expect(partJump(cues, { cue: 0, slide: 0 }, "9")).toBeNull();
		expect(partJump(cues, null, "c")).toBeNull();
		expect(isPartKey("c")).toBe(true);
		expect(isPartKey("x")).toBe(false);
		expect(isPartKey("L")).toBe(false);
	});
});
