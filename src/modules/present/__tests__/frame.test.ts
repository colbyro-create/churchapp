import { describe, expect, it } from "vitest";
import type { Cue } from "../deck";
import { fitClass, frameFor, positions, step } from "../frame";

const cue = (p: Partial<Cue>): Cue => ({
	id: "c",
	kind: "song",
	title: "T",
	detail: null,
	slides: [],
	backdrop: null,
	stageNote: null,
	empty: null,
	missingParts: [],
	credit: null,
	media: null,
	loop: false,
	...p,
});
const s = (text: string) => ({ label: null, text, caption: null });

const cues: Cue[] = [
	cue({ id: "h", kind: "header", title: "Worship" }),
	cue({
		id: "a",
		title: "Song A",
		slides: [s("a1"), s("a2")],
		credit: "A · CCLI Song #1",
		stageNote: "soft",
	}),
	cue({ id: "w", kind: "words", title: "Prayer" }),
	cue({ id: "b", title: "Song B", slides: [s("b1")] }),
];

describe("positions / step", () => {
	it("skips headings and gives empty items one blank stop", () => {
		expect(positions(cues)).toEqual([
			{ cue: 1, slide: 0 },
			{ cue: 1, slide: 1 },
			{ cue: 2, slide: -1 },
			{ cue: 3, slide: 0 },
		]);
	});
	it("moves one at a time and stops at the ends", () => {
		const list = positions(cues);
		expect(step(list, null, 1)).toEqual({ cue: 1, slide: 0 });
		expect(step(list, { cue: 1, slide: 1 }, 1)).toEqual({ cue: 2, slide: -1 });
		expect(step(list, { cue: 3, slide: 0 }, 1)).toEqual({ cue: 3, slide: 0 });
		expect(step(list, { cue: 1, slide: 0 }, -1)).toEqual({ cue: 1, slide: 0 });
		expect(step([], null, 1)).toBeNull();
	});
});

describe("frameFor", () => {
	it("shows the slide, credit on the first slide only, and what's next", () => {
		const f = frameFor(cues, { cue: 1, slide: 0 }, "live", 3);
		expect(f.slide?.text).toBe("a1");
		expect(f.credit).toBe("A · CCLI Song #1");
		expect(f.next?.text).toBe("a2");
		expect(f.nextTitle).toBeNull();
		expect(f.stageNote).toBe("soft");
		expect(frameFor(cues, { cue: 1, slide: 1 }, "live", 4).credit).toBeNull();
	});
	it("names the next item when the next slide starts it", () => {
		const f = frameFor(cues, { cue: 1, slide: 1 }, "live", 1);
		expect(f.nextTitle).toBe("Prayer");
		expect(f.next).toBeNull();
		expect(frameFor(cues, { cue: 2, slide: -1 }, "live", 1).slide).toBeNull();
	});
});

describe("fitClass", () => {
	it("short words get big type, long passages smaller", () => {
		expect(fitClass("Amazing grace\nHow sweet")).toBe("xl");
		expect(fitClass("x".repeat(300))).toBe("sm");
	});
});

describe("Ready → Show layers (docs/07 § 126)", () => {
	const media = {
		id: "v",
		kind: "video" as const,
		url: "",
		name: "Video",
		sound: true,
		end: "logo" as const,
	};
	it("black and logo beat a shown video, which beats the slide", async () => {
		const { projectorLayer, EMPTY_FRAME } = await import("../frame");
		const shown = {
			...EMPTY_FRAME,
			mode: "live" as const,
			showing: {
				kind: "media" as const,
				media,
				end: "logo" as const,
				key: 1,
				paused: false,
				volume: 1,
			},
		};
		expect(projectorLayer(shown)).toBe("media");
		expect(projectorLayer({ ...shown, mode: "black" })).toBe("black");
		expect(projectorLayer({ ...shown, mode: "logo" })).toBe("logo");
		expect(
			projectorLayer({ ...shown, showing: { kind: "loop", key: 2 } }),
		).toBe("loop");
		expect(projectorLayer({ ...shown, showing: null })).toBe("slide");
	});
	it("loop pictures advance by the seconds chosen", async () => {
		const { loopIndex } = await import("../frame");
		expect(loopIndex(3, 0, 8)).toBe(0);
		expect(loopIndex(3, 17, 8)).toBe(2);
		expect(loopIndex(3, 25, 8)).toBe(0);
		expect(loopIndex(0, 25, 8)).toBe(0);
	});
});
