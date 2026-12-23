import { describe, expect, it } from "vitest";
import { type Backdrop, buildDeck, type DeckItemInput } from "../deck";

const bd = (id: string): Backdrop => ({
	id,
	kind: "image",
	url: `u/${id}`,
	name: id,
});
const backdrops = new Map([
	["a", bd("a")],
	["b", bd("b")],
]);
const item = (p: Partial<DeckItemInput>): DeckItemInput => ({
	id: "i",
	itemType: "segment",
	title: "T",
	refScripture: null,
	song: null,
	present: null,
	...p,
});

describe("buildDeck", () => {
	it("songs use this week's order, else the song's", () => {
		const song = {
			id: "s",
			lyrics: "[Verse 1]\nA\n[Chorus]\nB",
			sequence: "V1, C",
			defaultKey: "G",
		};
		const [c1] = buildDeck([item({ itemType: "song", song })], backdrops, null);
		expect(c1.slides.map((s) => s.text)).toEqual(["A", "B"]);
		expect(c1.detail).toBe("Key G");
		const [c2] = buildDeck(
			[
				item({
					itemType: "song",
					song,
					present: {
						sequence: "C, V1, C",
						body: null,
						translation: null,
						backdropId: null,
						stageNote: "soft",
						hidden: false,
					},
				}),
			],
			backdrops,
			null,
		);
		expect(c2.slides.map((s) => s.text)).toEqual(["B", "A", "B"]);
		expect(c2.stageNote).toBe("soft");
	});

	it("explains empty items, skips hidden ones, keeps headers", () => {
		const deck = buildDeck(
			[
				item({ id: "h", itemType: "header", title: "Worship" }),
				item({ id: "s", itemType: "song" }),
				item({
					id: "x",
					present: {
						sequence: null,
						body: "hi",
						translation: null,
						backdropId: null,
						stageNote: null,
						hidden: true,
					},
				}),
			],
			backdrops,
			null,
		);
		expect(deck.map((c) => c.id)).toEqual(["h", "s"]);
		expect(deck[1].empty).toMatch(/Not linked/);
	});

	it("scripture captions + backdrop falls back to the service's", () => {
		const [c] = buildDeck(
			[
				item({
					itemType: "scripture",
					title: "Reading",
					refScripture: "Psalm 23:1",
					present: {
						sequence: null,
						body: "The LORD is my shepherd",
						translation: "ESV",
						backdropId: null,
						stageNote: null,
						hidden: false,
					},
				}),
			],
			backdrops,
			"b",
		);
		expect(c.slides[0].caption).toBe("Psalm 23:1 (ESV)");
		expect(c.backdrop?.id).toBe("b");
	});
});
