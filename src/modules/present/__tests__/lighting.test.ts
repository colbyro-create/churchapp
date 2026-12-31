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
		expect(normalizeLighting(null)).toEqual({
			fixtures: [],
			looks: [],
			spots: [],
		});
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

// ---- HC Lights (§ 163) ----
import {
	aimOf,
	aimToPanTilt,
	anyMoving,
	effectFactor,
	type Fixture as Fx,
	buildFrame as frameOf,
	heartCityRoom,
	liveLevels,
	moveAims,
	normalizeLighting as normalize,
	patchProblems as problems,
	starterFixtures,
	fixtureValues as valuesOf,
} from "../lighting";

describe("HC Lights moves", () => {
	it("solid is always full; strobe flashes; chase lights one at a time", () => {
		expect(effectFactor("solid", 50, 1234)).toBe(1);
		expect(effectFactor(undefined, 50, 1234)).toBe(1);
		expect(effectFactor("strobe", 0, 0)).toBe(1);
		expect(effectFactor("strobe", 0, 200)).toBe(0);
		const lit = [0, 1, 2].map((i) => effectFactor("chase", 0, 0, i, 3));
		expect(lit).toEqual([1, 0.08, 0.08]);
		expect(effectFactor("chase", 0, 700, 1, 3)).toBe(1);
		const f = effectFactor("fade", 50, 1000);
		expect(f).toBeGreaterThanOrEqual(0.15);
		expect(f).toBeLessThanOrEqual(1);
	});

	it("liveLevels runs a chase along the group and leaves haze alone", () => {
		const fx: Fx[] = ["a", "b", "c"].map((id, i) => ({
			id,
			name: id,
			address: 1 + i * 3,
			kind: "rgb",
			group: "G",
		}));
		fx.push({
			id: "h",
			name: "Haze",
			address: 20,
			kind: "haze",
			group: "Haze",
		});
		const lv = {
			a: { i: 100, c: "#ffffff", fx: "chase" as const, sp: 0 },
			b: { i: 100, c: "#ffffff", fx: "chase" as const, sp: 0 },
			c: { i: 100, c: "#ffffff", fx: "chase" as const, sp: 0 },
			h: { i: 60, c: "#ffffff", fx: "strobe" as const },
		};
		const out = liveLevels(fx, lv, 0);
		expect(out.a.i).toBe(100);
		expect(out.b.i).toBeCloseTo(8);
		expect(out.h.i).toBe(60);
		expect(anyMoving(lv)).toBe(true);
		expect(anyMoving({ a: { i: 100, c: "#fff" } })).toBe(false);
	});
});

describe("HC Lights moving lights", () => {
	const movers: Fx[] = [100, 300, 600, 800].map((x, i) => ({
		id: `m${i}`,
		name: `M${i}`,
		address: 1 + i * 6,
		kind: "mover",
		group: "Movers",
		x,
		y: 500,
	}));
	const aims = Object.fromEntries(
		movers.map((m, i) => [m.id, { ax: 20 + i * 10, ay: 50 }]),
	);

	it("together keeps the spacing", () => {
		const out = moveAims("together", movers, aims, "m0", { ax: 30, ay: 40 });
		expect(out.m0).toEqual({ ax: 30, ay: 40 });
		expect(out.m3).toEqual({ ax: 60, ay: 40 });
	});
	it("fan spreads them evenly around the finger", () => {
		const out = moveAims("fan", movers, aims, "m1", { ax: 50, ay: 20 });
		expect(out.m0.ax).toBeLessThan(out.m1.ax);
		expect(out.m3.ax - out.m2.ax).toBe(out.m2.ax - out.m1.ax);
		expect(Math.round((out.m0.ax + out.m3.ax) / 2)).toBe(50);
	});
	it("mirror flips the other side of the stage", () => {
		const out = moveAims("mirror", movers, aims, "m0", { ax: 20, ay: 30 });
		expect(out.m1).toEqual({ ax: 20, ay: 30 });
		expect(out.m2).toEqual({ ax: 80, ay: 30 });
	});
	it("stays inside the picture", () => {
		const out = moveAims("together", movers, aims, "m3", { ax: 100, ay: -20 });
		for (const a of Object.values(out)) {
			expect(a.ax).toBeLessThanOrEqual(100);
			expect(a.ay).toBeGreaterThanOrEqual(0);
		}
	});
	it("unaimed lights start where they hang, not on top of each other", () => {
		expect(aimOf(movers[0], undefined).ax).toBeLessThan(
			aimOf(movers[3], undefined).ax,
		);
		expect(aimOf(movers[0], { i: 0, c: "#fff", ax: 7, ay: 9 })).toEqual({
			ax: 7,
			ay: 9,
		});
	});
	it("aim → pan/tilt stays in the safe middle", () => {
		expect(aimToPanTilt(0, 0)).toEqual([64, 20]);
		expect(aimToPanTilt(100, 100)).toEqual([192, 230]);
		expect(aimToPanTilt(500, -5)).toEqual([192, 20]);
	});
	it("a mover sends pan, tilt, dimmer, colour; blackout holds the aim", () => {
		const lv = { i: 100, c: "#ff0000", ax: 50, ay: 50 };
		expect(valuesOf("mover", lv)).toEqual([128, 125, 255, 255, 0, 0]);
		const f = frameOf([movers[0]], { m0: lv }, 100, true);
		expect([...f.slice(0, 6)]).toEqual([128, 125, 0, 0, 0, 0]);
	});
	it("haze ignores master and blackout", () => {
		const h: Fx = {
			id: "h",
			name: "F1",
			address: 1,
			kind: "haze",
			group: "Haze",
		};
		expect(frameOf([h], { h: { i: 50, c: "#fff" } }, 0, true)[0]).toBe(128);
	});
});

describe("HC Lights saved data", () => {
	it("keeps spots and positions, drops junk", () => {
		const s = normalize({
			fixtures: [
				{
					id: "m",
					name: "MB1",
					address: 1,
					kind: "mover",
					group: "",
					x: 5,
					y: 6,
				},
			],
			looks: [],
			spots: [
				{ id: "s", name: "Wall", aims: { m: { ax: 10, ay: 20 } } },
				{ junk: true },
			],
		});
		expect(s.fixtures[0]).toMatchObject({ x: 5, y: 6 });
		expect(s.spots).toEqual([
			{ id: "s", name: "Wall", aims: { m: { ax: 10, ay: 20 } } },
		]);
		expect(normalize(null).spots).toEqual([]);
	});
	it("the Heart City starter room fits the universe with no clashes", () => {
		const f = starterFixtures();
		expect(f).toHaveLength(heartCityRoom().length);
		expect(problems(f)).toEqual([]);
		expect(new Set(f.map((x) => x.name)).size).toBe(f.length);
		for (const x of f) {
			expect(x.x).toBeTypeOf("number");
			expect(x.address).toBeGreaterThan(0);
		}
	});
});
