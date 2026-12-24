// Pure rules for Heart City Present step 3 (docs/07 § 127).
import { describe, expect, it } from "vitest";
import { buildDeck } from "../deck";
import { EMPTY_FRAME, frameFor } from "../frame";
import { commandSchema, normalizeAnnotations } from "../live-rules";
import {
	cleanMessage,
	countdownLeft,
	nurseryText,
	pauseTimer,
	resumeTimer,
	signedClock,
	startTimer,
	timerLeft,
	timerTone,
} from "../overlays";
import { normalizeSermon, sermonSlides } from "../sermon";
import { parseSongSelect } from "../songselect";
import { DEFAULT_THEMES, normalizeThemes, themeKindFor } from "../themes";

describe("themes", () => {
	it("falls back to defaults and clamps", () => {
		expect(normalizeThemes(null)).toEqual(DEFAULT_THEMES);
		const t = normalizeThemes({
			lyrics: {
				size: 500,
				place: "lower",
				shade: "nope",
				font: "serif",
				caps: true,
			},
		});
		expect(t.lyrics).toEqual({
			size: 140,
			place: "lower",
			shade: "shadow",
			font: "serif",
			caps: true,
		});
		expect(t.scripture).toEqual(DEFAULT_THEMES.scripture);
	});
	it("maps cue kinds to themes", () => {
		expect(themeKindFor("song")).toBe("lyrics");
		expect(themeKindFor("scripture")).toBe("scripture");
		expect(themeKindFor("words")).toBe("words");
	});
});

describe("overlays", () => {
	it("counts down and never below zero", () => {
		const c = {
			endsAt: 10_000,
			style: "big" as const,
			label: "",
			atZero: "logo" as const,
		};
		expect(countdownLeft(c, 0)).toBe(10);
		expect(countdownLeft(c, 20_000)).toBe(0);
	});
	it("runs, pauses and resumes the sermon timer; colours by time left", () => {
		const t = startTimer(35, 0);
		expect(timerLeft(t, 60_000)).toBe(35 * 60 - 60);
		const p = pauseTimer(t, 60_000);
		expect(p.endsAt).toBeNull();
		expect(timerLeft(p, 999_999)).toBe(35 * 60 - 60);
		const r = resumeTimer(p, 100_000);
		expect(timerLeft(r, 100_000)).toBe(35 * 60 - 60);
		expect(timerTone(600)).toBe("ok");
		expect(timerTone(90)).toBe("soon");
		expect(timerTone(-5)).toBe("over");
		expect(signedClock(-65)).toBe("-1:05");
		expect(signedClock(125)).toBe("2:05");
	});
	it("nursery line has only the code and room", () => {
		expect(nurseryText("a4k7", "Nursery")).toBe(
			"Parent of A4K7, please come to the kids area — Nursery",
		);
		expect(cleanMessage("  hi \n there  ")).toBe("hi there");
		expect(cleanMessage("x".repeat(500))).toHaveLength(120);
	});
});

describe("sermon notes", () => {
	it("keeps steps with words or notes; one slide each", () => {
		const s = normalizeSermon(
			JSON.stringify({
				steps: [
					{
						screen: "God is faithful",
						notes: "Tell the story",
						ref: "Lam 3:23",
					},
					{ screen: "", notes: "", ref: "" },
					{ screen: "", notes: "Pause here" },
					"junk",
				],
			}),
		);
		expect(s.steps).toHaveLength(2);
		const slides = sermonSlides(s);
		expect(slides[0]).toMatchObject({
			text: "God is faithful",
			caption: "Lam 3:23",
			notes: "Tell the story",
		});
		expect(slides[1]).toMatchObject({
			text: "",
			label: "Point 2",
			notes: "Pause here",
		});
		expect(normalizeSermon("not json").steps).toEqual([]);
	});
	it("sermon notes win over typed words in the deck", () => {
		const cues = buildDeck(
			[
				{
					id: "i1",
					itemType: "segment",
					title: "Message",
					refScripture: null,
					song: null,
					present: {
						sequence: null,
						body: "Old words",
						translation: null,
						backdropId: null,
						stageNote: null,
						hidden: false,
						sermon: { steps: [{ screen: "A", notes: "n", ref: "" }] },
					},
				},
			],
			new Map(),
			null,
		);
		expect(cues[0].hasNotes).toBe(true);
		expect(cues[0].slides.map((s) => s.text)).toEqual(["A"]);
		const f = frameFor(cues, { cue: 0, slide: 0 }, "live", 1);
		expect(f.cueKind).toBe("words");
		expect(f.slide?.notes).toBe("n");
	});
});

describe("frames carry overlays", () => {
	it("defaults are empty", () => {
		expect(EMPTY_FRAME.countdown).toBeNull();
		expect(EMPTY_FRAME.props).toEqual([]);
		const f = frameFor([], null, "logo", 1, {
			logoBug: true,
			message: { text: "hi", key: 1 },
		});
		expect(f.logoBug).toBe(true);
		expect(f.message?.text).toBe("hi");
	});
});

describe("remote commands + Pencil marks", () => {
	it("accepts only known commands", () => {
		expect(commandSchema.safeParse({ kind: "next" }).success).toBe(true);
		expect(
			commandSchema.safeParse({ kind: "goto", cueId: "x", slide: 2 }).success,
		).toBe(true);
		expect(
			commandSchema.safeParse({ kind: "mode", mode: "black" }).success,
		).toBe(true);
		expect(
			commandSchema.safeParse({ kind: "mode", mode: "party" }).success,
		).toBe(false);
		expect(commandSchema.safeParse({ kind: "delete" }).success).toBe(false);
		expect(
			commandSchema.safeParse({ kind: "timer", action: "start", minutes: 999 })
				.success,
		).toBe(false);
	});
	it("cleans strokes", () => {
		const a = normalizeAnnotations({
			strokes: [
				{
					at: "i1:0",
					tool: "highlight",
					color: "#F5B841",
					pts: [
						[0.12345, 0.5],
						[2, 1],
						["x", 1],
					],
				},
				{ at: "i1:0", tool: "pen", color: "red", pts: [[0.1, 0.1]] },
				{ at: 5, pts: [[0, 0]] },
				{ at: "i1:1", pts: [] },
			],
		});
		expect(a.strokes).toHaveLength(2);
		expect(a.strokes[0].pts).toEqual([[0.123, 0.5]]);
		expect(a.strokes[1].color).toBe("#0B2E36");
	});
});

describe("SongSelect paste", () => {
	// Public-domain hymn only.
	const paste = `Amazing Grace

Verse 1
Amazing grace how sweet the sound
That saved a wretch like me

Verse 2
'Twas grace that taught my heart to fear
And grace my fears relieved

CCLI Song # 22025
John Newton
© Words: Public Domain
For use solely with the SongSelect® Terms of Use. All rights reserved.
CCLI License # 1234567`;
	it("finds title, writer, number, parts and drops the footer", () => {
		const p = parseSongSelect(paste);
		expect(p.title).toBe("Amazing Grace");
		expect(p.author).toBe("John Newton");
		expect(p.ccliNumber).toBe("22025");
		expect(p.sequence).toBe("Verse 1, Verse 2");
		expect(p.lyrics).toContain("[Verse 1]".slice(1, 8));
		expect(p.lyrics).not.toMatch(/CCLI|©|SongSelect/);
	});
	it("works without a footer", () => {
		const p = parseSongSelect("My Song\n\nLine one\nLine two");
		expect(p.title).toBe("My Song");
		expect(p.ccliNumber).toBeNull();
		expect(p.lyrics).toBe("Line one\nLine two");
	});
});
