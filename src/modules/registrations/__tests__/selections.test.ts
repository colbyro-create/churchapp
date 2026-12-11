import { describe, expect, it } from "vitest";
import {
	needOf,
	placeGroup,
	priceFor,
	promotable,
	resolveSelections,
	STANDARD,
	selectionSpotsLeft,
	submissionLabel,
	totalCents,
} from "../rules";

const types = [
	{ id: "stu", name: "Student", priceCents: 15000, leadersOnly: false },
	{ id: "ldr", name: "Leader", priceCents: 7500, leadersOnly: false },
	{ id: "comp", name: "Staff comp", priceCents: null, leadersOnly: true },
];

describe("placeGroup with selection types", () => {
	const base = {
		capacity: null,
		confirmed: 0,
		waitlistEnabled: true,
		waiting: false,
	};
	it("confirms when nothing is limited", () => {
		expect(placeGroup(base, 3, { stu: 3 })).toBe("confirmed");
	});
	it("waits when the picked type is full, even with overall room", () => {
		const c = { ...base, selections: { stu: { capacity: 2, confirmed: 2 } } };
		expect(placeGroup(c, 1, { stu: 1 })).toBe("waitlisted");
		expect(placeGroup(c, 1, { ldr: 1 })).toBe("confirmed");
	});
	it("needs room in every type the group picked", () => {
		const c = {
			...base,
			selections: {
				stu: { capacity: 10, confirmed: 0 },
				ldr: { capacity: 1, confirmed: 1 },
			},
		};
		expect(placeGroup(c, 2, { stu: 1, ldr: 1 })).toBe("waitlisted");
	});
	it("is full without a waitlist", () => {
		const c = {
			...base,
			waitlistEnabled: false,
			selections: { stu: { capacity: 1, confirmed: 1 } },
		};
		expect(placeGroup(c, 1, { stu: 1 })).toBe("full");
	});
	it("doesn't let newcomers jump the line", () => {
		const c = {
			...base,
			waiting: true,
			selections: { stu: { capacity: 5, confirmed: 1 } },
		};
		expect(placeGroup(c, 1, { stu: 1 })).toBe("waitlisted");
	});
});

describe("promotable with selection types", () => {
	const at = (m: number) => new Date(2027, 0, 1, 0, m);
	it("skips groups whose type is still full", () => {
		const ids = promotable(
			null,
			0,
			[
				{ groupId: "a", size: 1, queuedAt: at(1), need: { stu: 1 } },
				{ groupId: "b", size: 1, queuedAt: at(2), need: { ldr: 1 } },
			],
			{
				stu: { capacity: 2, confirmed: 2 },
				ldr: { capacity: 3, confirmed: 2 },
			},
		);
		expect(ids).toEqual(["b"]);
	});
	it("uses up a type's room in line order", () => {
		const ids = promotable(
			null,
			0,
			[
				{ groupId: "a", size: 1, queuedAt: at(1), need: { stu: 1 } },
				{ groupId: "b", size: 1, queuedAt: at(2), need: { stu: 1 } },
			],
			{ stu: { capacity: 3, confirmed: 2 } },
		);
		expect(ids).toEqual(["a"]);
	});
	it("still respects the overall limit", () => {
		const ids = promotable(
			3,
			2,
			[
				{ groupId: "a", size: 2, queuedAt: at(1), need: { stu: 2 } },
				{ groupId: "b", size: 1, queuedAt: at(2), need: { ldr: 1 } },
			],
			{},
		);
		expect(ids).toEqual(["b"]);
	});
});

describe("resolveSelections", () => {
	it("everyone is Standard without types", () => {
		expect(resolveSelections([], ["p1"], {}, { byLeader: false })).toEqual({
			ok: true,
			byPerson: { p1: null },
		});
	});
	it("members must pick, and not a leaders-only type", () => {
		expect(resolveSelections(types, ["p1"], {}, { byLeader: false }).ok).toBe(
			false,
		);
		expect(
			resolveSelections(types, ["p1"], { p1: "comp" }, { byLeader: false }).ok,
		).toBe(false);
		expect(
			resolveSelections(types, ["p1"], { p1: "ldr" }, { byLeader: false }),
		).toEqual({ ok: true, byPerson: { p1: "ldr" } });
	});
	it("leaders may use leaders-only types and default to the first", () => {
		expect(
			resolveSelections(
				types,
				["p1", "p2"],
				{ p2: "comp" },
				{ byLeader: true },
			),
		).toEqual({ ok: true, byPerson: { p1: "stu", p2: "comp" } });
	});
	it("rejects a type from somewhere else", () => {
		expect(
			resolveSelections(types, ["p1"], { p1: "nope" }, { byLeader: true }).ok,
		).toBe(false);
	});
});

describe("prices and counts", () => {
	it("prices by type, or the registration price without types", () => {
		expect(priceFor(types, "stu", 999)).toBe(15000);
		expect(priceFor(types, "comp", 999)).toBeNull();
		expect(priceFor([], null, 2500)).toBe(2500);
		expect(totalCents([15000, 7500, null])).toBe(22500);
	});
	it("counts people per type", () => {
		expect(needOf(["stu", "stu", null])).toEqual({ stu: 2, [STANDARD]: 1 });
	});
	it("spots left is the smaller of the two limits", () => {
		expect(
			selectionSpotsLeft(
				{ capacity: 10, confirmed: 8 },
				{ capacity: 5, confirmed: 1 },
			),
		).toBe(2);
		expect(
			selectionSpotsLeft(
				{ capacity: null, confirmed: 8 },
				{ capacity: 5, confirmed: 1 },
			),
		).toBe(4);
		expect(
			selectionSpotsLeft(
				{ capacity: null, confirmed: 0 },
				{ capacity: null, confirmed: 1 },
			),
		).toBeNull();
	});
	it("labels sign-up numbers", () => {
		expect(submissionLabel(1042)).toBe("#1042");
		expect(submissionLabel(null)).toBe("—");
	});
});
