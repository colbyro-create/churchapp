import { describe, expect, it } from "vitest";
import {
	buildFrame,
	type Fixture,
	fixtureValues,
	groupFixtures,
	mixFrames,
	mixLevels,
	nextAddress,
	normalizeLighting,
	openPacket,
	patchProblems,
	proPacket,
} from "../lighting";

const fx = (
	id: string,
	address: number,
	kind: Fixture["kind"],
	group = "",
): Fixture => ({
	id,
	name: id,
	address,
	kind,
	group,
});

describe("lighting rules (§ 162)", () => {
	it("turns levels into channel values per kind", () => {
		expect(fixtureValues("dimmer", { i: 50, c: "#000000" })).toEqual([128]);
		expect(fixtureValues("rgb", { i: 100, c: "#ff8000" })).toEqual([
			255, 128, 0,
		]);
		expect(fixtureValues("rgb", { i: 50, c: "#ff8000" })).toEqual([128, 64, 0]);
		// Dimmer channel carries brightness; colour stays full.
		expect(fixtureValues("drgb", { i: 40, c: "#0197b2" })).toEqual([
			102, 1, 151, 178,
		]);
		// White comes out of the shared part of the colour.
		expect(fixtureValues("rgbw", { i: 100, c: "#ffffff" })).toEqual([
			0, 0, 0, 255,
		]);
		expect(fixtureValues("drgbw", { i: 100, c: "#ff4040" })).toEqual([
			255, 191, 0, 0, 64,
		]);
		// Master scales; no level = off.
		expect(fixtureValues("dimmer", { i: 100, c: "#fff" }, 50)).toEqual([128]);
		expect(fixtureValues("rgb", undefined)).toEqual([0, 0, 0]);
	});

	it("builds a 512-channel frame at each light's address", () => {
		const fixtures = [fx("a", 1, "dimmer"), fx("b", 10, "drgb")];
		const f = buildFrame(fixtures, {
			a: { i: 100, c: "#fff" },
			b: { i: 100, c: "#ff0000" },
		});
		expect(f.length).toBe(512);
		expect(f[0]).toBe(255);
		expect([...f.slice(9, 13)]).toEqual([255, 255, 0, 0]);
		expect(f[1]).toBe(0);
		expect(
			buildFrame(fixtures, { a: { i: 100, c: "#fff" } }, 100, true).every(
				(v) => v === 0,
			),
		).toBe(true);
	});

	it("cross-fades frames and levels", () => {
		const a = new Uint8Array(512);
		const b = new Uint8Array(512).fill(200);
		expect(mixFrames(a, b, 0.5)[0]).toBe(100);
		expect(mixFrames(a, b, 2)[0]).toBe(200);
		const m = mixLevels(
			[fx("x", 1, "rgb")],
			{ x: { i: 0, c: "#000000" } },
			{ x: { i: 100, c: "#ff0000" } },
			0.5,
		);
		expect(m.x).toEqual({ i: 50, c: "#800000" });
	});

	it("finds clashing addresses and the next free channel", () => {
		const fixtures = [
			fx("Wash", 1, "drgb"),
			fx("Spot", 4, "dimmer"),
			fx("Edge", 511, "rgb"),
		];
		const p = patchProblems(fixtures);
		expect(p).toContain("Wash and Spot share channel 4.");
		expect(p).toContain("Edge runs past channel 512.");
		expect(patchProblems([fx("a", 1, "rgb"), fx("b", 4, "rgb")])).toEqual([]);
		expect(nextAddress([fx("a", 1, "rgb"), fx("b", 4, "drgbw")], "rgb")).toBe(
			9,
		);
		expect(nextAddress([], "dimmer")).toBe(1);
	});

	it("makes the bytes each box wants", () => {
		const frame = new Uint8Array(512);
		frame[0] = 7;
		const pro = proPacket(frame);
		expect(pro.length).toBe(518);
		expect([...pro.slice(0, 6)]).toEqual([0x7e, 6, 1, 2, 0, 7]);
		expect(pro[517]).toBe(0xe7);
		const open = openPacket(frame);
		expect(open.length).toBe(513);
		expect([open[0], open[1]]).toEqual([0, 7]);
	});

	it("cleans stored settings and drops levels for removed lights", () => {
		const s = normalizeLighting({
			fixtures: [
				fx("a", 1, "dimmer"),
				{ id: "bad", name: "", address: 0, kind: "x" },
				fx("a", 5, "rgb"),
			],
			looks: [
				{
					id: "l1",
					name: "Walk-in",
					color: "#ABCDEF",
					fade: 2.3,
					levels: {
						a: { i: 55.4, c: "#FFFFFF" },
						gone: { i: 10, c: "#000000" },
					},
				},
				{ id: "l2", name: "" },
			],
		});
		expect(s.fixtures.map((f) => f.id)).toEqual(["a"]);
		expect(s.looks).toHaveLength(1);
		expect(s.looks[0]).toMatchObject({
			color: "#abcdef",
			fade: 2.5,
			levels: { a: { i: 55, c: "#ffffff" } },
		});
		expect(normalizeLighting(null)).toEqual({ fixtures: [], looks: [] });
	});

	it("groups lights for the console, named groups first", () => {
		const g = groupFixtures([
			fx("c", 9, "dimmer"),
			fx("a", 5, "dimmer", "Stage"),
			fx("b", 1, "dimmer", "House"),
		]);
		expect(g.map((x) => x.group)).toEqual(["House", "Stage", ""]);
	});
});
