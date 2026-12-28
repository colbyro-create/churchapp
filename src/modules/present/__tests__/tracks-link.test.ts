import { describe, expect, it } from "vitest";
import {
	DEFAULT_MIDI,
	describeMidi,
	describeMidiAction,
	midiAction,
	midiSlide,
	normalizeMidi,
	noteName,
	nthSong,
	parseMidi,
} from "../midi";

describe("parseMidi", () => {
	it("reads note on, program change and controllers", () => {
		expect(parseMidi([0x90, 41, 100])).toEqual({
			kind: "note",
			ch: 1,
			num: 41,
			vel: 100,
		});
		expect(parseMidi([0xc3, 2])).toEqual({ kind: "pc", ch: 4, num: 2 });
		expect(parseMidi([0xbf, 20, 127])).toEqual({
			kind: "cc",
			ch: 16,
			num: 20,
			val: 127,
		});
	});
	it("ignores note off, velocity 0, clock and junk", () => {
		expect(parseMidi([0x80, 41, 0])).toBeNull();
		expect(parseMidi([0x90, 41, 0])).toBeNull();
		expect(parseMidi([0xf8])).toBeNull();
		expect(parseMidi(null)).toBeNull();
	});
});

describe("cue map", () => {
	it("starter cues: C1 = next, F1 = chorus, program change = song", () => {
		const note = (num: number) =>
			({ kind: "note", ch: 1, num, vel: 90 }) as const;
		expect(midiAction(DEFAULT_MIDI, note(36))).toEqual({ do: "next" });
		expect(midiAction(DEFAULT_MIDI, note(41))).toEqual({
			do: "part",
			key: "C",
		});
		expect(midiAction(DEFAULT_MIDI, note(48))).toEqual({ do: "verse", n: 1 });
		expect(midiAction(DEFAULT_MIDI, note(100))).toBeNull();
		expect(midiAction(DEFAULT_MIDI, { kind: "pc", ch: 1, num: 3 })).toEqual({
			do: "song",
			n: 3,
		});
		const zero = { ...DEFAULT_MIDI, firstNumber: 0 as const };
		expect(midiAction(zero, { kind: "pc", ch: 1, num: 0 })).toEqual({
			do: "song",
			n: 1,
		});
		const off = { ...DEFAULT_MIDI, songsByProgram: false };
		expect(midiAction(off, { kind: "pc", ch: 1, num: 3 })).toBeNull();
	});
	it("only listens on the chosen channel", () => {
		const ch2 = { ...DEFAULT_MIDI, channel: 2 };
		expect(
			midiAction(ch2, { kind: "note", ch: 1, num: 36, vel: 1 }),
		).toBeNull();
		expect(midiAction(ch2, { kind: "note", ch: 2, num: 36, vel: 1 })).toEqual({
			do: "next",
		});
	});
	it("slide numbers mode picks slides from note numbers", () => {
		const s = {
			...DEFAULT_MIDI,
			mode: "slides" as const,
			firstNumber: 0 as const,
		};
		expect(midiSlide(s, { kind: "note", ch: 1, num: 0, vel: 1 })).toBe(0);
		expect(midiSlide(s, { kind: "note", ch: 1, num: 4, vel: 1 })).toBe(4);
		expect(
			midiSlide(DEFAULT_MIDI, { kind: "note", ch: 1, num: 4, vel: 1 }),
		).toBeNull();
		const one = { ...s, firstNumber: 1 as const };
		expect(midiSlide(one, { kind: "note", ch: 1, num: 0, vel: 1 })).toBeNull();
	});
	it("controllers fire on press, not release", () => {
		const s = normalizeMidi({
			rules: [{ when: { kind: "cc", num: 20 }, action: { do: "clearAll" } }],
		});
		expect(midiAction(s, { kind: "cc", ch: 1, num: 20, val: 127 })).toEqual({
			do: "clearAll",
		});
		expect(midiAction(s, { kind: "cc", ch: 1, num: 20, val: 0 })).toBeNull();
	});
});

describe("normalizeMidi", () => {
	it("nothing saved → starter set; junk cleaned; first rule per note wins", () => {
		expect(normalizeMidi(null)).toEqual(DEFAULT_MIDI);
		const s = normalizeMidi({
			mode: "weird",
			channel: 40,
			firstNumber: 7,
			rules: [
				{ when: { kind: "note", num: 60 }, action: { do: "next" } },
				{ when: { kind: "note", num: 60 }, action: { do: "prev" } },
				{ when: { kind: "note", num: 200 }, action: { do: "next" } },
				{ when: { kind: "pc", num: 1 }, action: { do: "next" } },
				{ when: { kind: "note", num: 61 }, action: { do: "part", key: "Z" } },
				{
					when: { kind: "note", num: 62 },
					action: { do: "macro", id: "Bad id!" },
				},
				{ when: { kind: "note", num: 63 }, action: { do: "song", n: 4 } },
			],
		});
		expect(s.mode).toBe("map");
		expect(s.channel).toBeNull();
		expect(s.firstNumber).toBe(1);
		expect(s.rules).toEqual([
			{ when: { kind: "note", num: 60 }, action: { do: "next" } },
			{ when: { kind: "note", num: 63 }, action: { do: "song", n: 4 } },
		]);
	});
	it("an empty cue list stays empty", () => {
		expect(normalizeMidi({ rules: [] }).rules).toEqual([]);
	});
});

describe("words", () => {
	it("names notes the Playback / Ableton way and describes cues", () => {
		expect(noteName(60)).toBe("C3");
		expect(noteName(36)).toBe("C1");
		expect(describeMidi({ kind: "note", num: 41 })).toBe("Note 41 (F1)");
		expect(describeMidiAction({ do: "part", key: "B" })).toBe("Bridge");
		expect(describeMidiAction({ do: "macro", id: "x" }, () => "Walk-in")).toBe(
			"Button: Walk-in",
		);
	});
	it("finds the Nth song, skipping other items", () => {
		const cues = [
			{ kind: "words" },
			{ kind: "song" },
			{ kind: "header" },
			{ kind: "song" },
		];
		expect(nthSong(cues, 1)).toBe(1);
		expect(nthSong(cues, 2)).toBe(3);
		expect(nthSong(cues, 3)).toBeNull();
	});
});
