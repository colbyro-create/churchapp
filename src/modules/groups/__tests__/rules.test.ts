import { describe, expect, it } from "vitest";
import { joinOutcome, visibleRoster } from "../rules";

describe("joinOutcome", () => {
	it("open joins now, request waits, closed refuses", () => {
		expect(joinOutcome("open")).toBe("active");
		expect(joinOutcome("request")).toBe("pending");
		expect(joinOutcome("closed")).toBe("refused");
	});
});

describe("visibleRoster", () => {
	const rows = [
		{ personId: "adult", isChild: false, householdId: "h1" },
		{ personId: "my-kid", isChild: true, householdId: "h2" },
		{ personId: "other-kid", isChild: true, householdId: "h3" },
	];
	it("hides other people's children from ordinary members", () => {
		const r = visibleRoster(rows, {
			seesMinors: false,
			familyPersonIds: new Set(["me", "my-kid"]),
		});
		expect(r.shown.map((x) => x.personId)).toEqual(["adult", "my-kid"]);
		expect(r.hiddenChildren).toBe(1);
	});
	it("staff see everyone", () => {
		const r = visibleRoster(rows, {
			seesMinors: true,
			familyPersonIds: new Set(),
		});
		expect(r.shown).toHaveLength(3);
		expect(r.hiddenChildren).toBe(0);
	});
});
