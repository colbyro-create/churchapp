// docs/07 § 132: screens, screen setups and Show buttons (pure rules).
import { describe, expect, it } from "vitest";
import type { Cue } from "../deck";
import { EMPTY_FRAME, type Frame, frameFor } from "../frame";
import {
	DEFAULT_MACROS,
	describeAction,
	macroCountdown,
	macroTarget,
	normalizeAction,
	normalizeMacros,
} from "../macros";
import {
	DEFAULT_SCREENS_DATA,
	frameForScreen,
	newId,
	normalizeScreens,
	screenUrl,
} from "../screens";

const cue = (p: Partial<Cue>): Cue => ({
	id: "c",
	kind: "words",
	title: "T",
	detail: null,
	slides: [{ label: null, text: "x", caption: null }],
	backdrop: null,
	stageNote: null,
	empty: null,
	missingParts: [],
	credit: null,
	media: null,
	loop: false,
	...p,
});
const cues: Cue[] = [
	cue({ id: "h", kind: "header", title: "Worship", slides: [] }),
	cue({ id: "w", title: "Welcome" }),
	cue({ id: "s1", kind: "song", title: "Song one" }),
	cue({ id: "s2", kind: "song", title: "Song two" }),
	cue({ id: "m", title: "Message", hasNotes: true }),
];

describe("screens", () => {
	it("falls back to the default screens and setups", () => {
		expect(normalizeScreens(null)).toEqual(DEFAULT_SCREENS_DATA);
		expect(normalizeScreens({ screens: "nope" })).toEqual(DEFAULT_SCREENS_DATA);
	});

	it("cleans saved screens: bad ids, duplicates, unknown roles", () => {
		const d = normalizeScreens({
			screens: [
				{ id: "front", name: "  Front   wall ", role: "audience" },
				{ id: "front", name: "Dup", role: "stage" },
				{ id: "Bad Id!", name: "x" },
				{ id: "pastor", name: "Pastor", role: "stage", layout: "pastor" },
				{ id: "odd", name: "", role: "hologram", layout: "huge", bg: "pink" },
			],
			setups: [
				{ id: "normal", name: "Normal", off: {} },
				{
					id: "quiet",
					name: "Quiet",
					off: { front: ["words", "lasers"], gone: ["words"] },
				},
			],
		});
		expect(d.screens.map((s) => s.id)).toEqual(["front", "pastor", "odd"]);
		expect(d.screens[0].name).toBe("Front wall");
		expect(d.screens[1].layout).toBe("pastor");
		expect(d.screens[2]).toMatchObject({
			name: "Screen",
			role: "audience",
			layout: "singers",
			bg: "green",
		});
		expect(d.setups[1].off).toEqual({ front: ["words"] });
	});

	it("a saved list with no setups still gets Normal", () => {
		const d = normalizeScreens({
			screens: [{ id: "a", name: "A", role: "audience" }],
		});
		expect(d.setups).toEqual([{ id: "normal", name: "Normal", off: {} }]);
	});

	it("takes a setup's layers off just that screen", () => {
		const f: Frame = {
			...EMPTY_FRAME,
			mode: "live",
			backdrop: {
				id: "b",
				kind: "image",
				url: "u",
				name: "B",
			} as Frame["backdrop"],
			message: { text: "Hi", key: 1 },
			logoBug: true,
			screenOff: { stream: ["words", "messages"], projector: ["props"] },
		};
		const stream = frameForScreen(f, "stream");
		expect(stream.mode).toBe("clear");
		expect(stream.message).toBeNull();
		expect(stream.backdrop).not.toBeNull();
		const proj = frameForScreen(f, "projector");
		expect(proj.mode).toBe("live");
		expect(proj.logoBug).toBe(false);
		expect(frameForScreen(f, "lobby")).toBe(f);
		// Words off never turns the logo or black screen back on.
		expect(frameForScreen({ ...f, mode: "black" }, "stream").mode).toBe(
			"black",
		);
	});

	it("frames carry the setup and the stage message", () => {
		const f = frameFor(cues, { cue: 1, slide: 0 }, "live", 1, {
			screenOff: { stream: ["words"] },
			stageMessage: { text: "Wrap it up", key: 2 },
		});
		expect(f.screenOff).toEqual({ stream: ["words"] });
		expect(f.stageMessage?.text).toBe("Wrap it up");
		expect(EMPTY_FRAME.stageMessage).toBeNull();
	});

	it("builds screen window links and fresh ids", () => {
		expect(
			screenUrl("p1", {
				id: "pastor",
				name: "Pastor",
				role: "stage",
				layout: "pastor",
				bg: "green",
			}),
		).toBe("/present/p1/screen/stage?s=pastor&name=Pastor&layout=pastor");
		expect(
			screenUrl("p1", {
				id: "yt",
				name: "YT",
				role: "stream",
				layout: "singers",
				bg: "black",
			}),
		).toContain("/screen/stream?s=yt&name=YT&bg=black");
		expect(newId("Front Wall", [])).toBe("front-wall");
		expect(newId("Front Wall", ["front-wall", "front-wall-2"])).toBe(
			"front-wall-3",
		);
		expect(newId("!!!", [])).toBe("item");
	});
});

describe("Show buttons", () => {
	it("nothing saved = the starter set; an empty list stays empty", () => {
		expect(normalizeMacros(null)).toEqual(DEFAULT_MACROS);
		expect(normalizeMacros([])).toEqual([]);
	});

	it("cleans saved buttons and drops steps that make no sense", () => {
		const m = normalizeMacros([
			{
				id: "go",
				name: "  Go  ",
				color: "rainbow",
				actions: [
					{ do: "goto", target: "moon" },
					{ do: "explode" },
					{ do: "message", text: "   " },
					{ do: "timer", minutes: 999 },
					{ do: "countdown", minutes: null },
					{ do: "countdown", minutes: "0" },
				],
			},
			{ id: "go", name: "Dup", actions: [] },
			{ id: "nameless", name: "  ", actions: [] },
		]);
		expect(m).toHaveLength(1);
		expect(m[0]).toMatchObject({ name: "Go", color: "teal" });
		expect(m[0].actions).toEqual([
			{ do: "goto", target: "first" },
			{ do: "timer", minutes: 180 },
			{ do: "countdown", minutes: null },
			{ do: "countdown", minutes: 1 },
		]);
		expect(normalizeAction({ do: "setup", setupId: "" })).toBeNull();
	});

	it("finds where Go to … lands", () => {
		expect(macroTarget(cues, "first", null)).toEqual({ cue: 1, slide: 0 });
		expect(macroTarget(cues, "firstSong", null)).toEqual({ cue: 2, slide: 0 });
		expect(macroTarget(cues, "sermon", null)).toEqual({ cue: 4, slide: 0 });
		expect(macroTarget(cues, "nextItem", { cue: 2, slide: 0 })).toEqual({
			cue: 3,
			slide: 0,
		});
		expect(macroTarget(cues, "nextItem", { cue: 4, slide: 0 })).toBeNull();
		expect(macroTarget(cues.slice(0, 2), "firstSong", null)).toBeNull();
		// A sermon item is found by its title too.
		const titled = [cue({ id: "x", title: "Sunday sermon" })];
		expect(macroTarget(titled, "sermon", null)).toEqual({ cue: 0, slide: 0 });
	});

	it("counts down to the start, or 5 minutes when the start is far off", () => {
		const now = Date.parse("2026-12-27T15:50:00Z");
		const soon = macroCountdown(null, "2026-12-27T16:00:00Z", now);
		expect(soon.endsAt).toBe(Date.parse("2026-12-27T16:00:00Z"));
		const past = macroCountdown(null, "2026-12-27T15:00:00Z", now);
		expect(past.endsAt).toBe(now + 5 * 60_000);
		const far = macroCountdown(null, "2026-12-28T16:00:00Z", now);
		expect(far.endsAt).toBe(now + 5 * 60_000);
		expect(macroCountdown(3, "2026-12-27T16:00:00Z", now).endsAt).toBe(
			now + 3 * 60_000,
		);
	});

	it("describes every step in plain words", () => {
		expect(describeAction({ do: "loop" })).toBe("Play the announcements loop");
		expect(describeAction({ do: "setup", setupId: "x" }, () => "Normal")).toBe(
			"Screens: Normal",
		);
		expect(describeAction({ do: "setup", setupId: "x" })).toContain("removed");
		expect(describeAction({ do: "stage", text: "Hi" })).toBe(
			"To the stage: “Hi”",
		);
	});
});
