import { describe, expect, it } from "vitest";
import { teamCoverage } from "../overview-rules";
import { weekNumbers } from "../series-weeks";

describe("weekNumbers", () => {
	it("numbers each series' plans by date", () => {
		const d = (s: string) => new Date(`2026-12-${s}T16:00:00Z`);
		const w = weekNumbers([
			{ id: "c", seriesId: "s1", startsAt: d("20") },
			{ id: "a", seriesId: "s1", startsAt: d("06") },
			{ id: "b", seriesId: "s1", startsAt: d("13") },
			{ id: "x", seriesId: "s2", startsAt: d("13") },
		]);
		expect([w.get("a"), w.get("b"), w.get("c"), w.get("x")]).toEqual([
			1, 2, 3, 1,
		]);
	});
});

describe("teamCoverage", () => {
	it("sums needed and filled per team, skipping teams not needed", () => {
		const cell = (needed: number, open: number) => ({
			needed,
			open,
			people: [],
		});
		const m = teamCoverage(
			[
				{
					name: "Worship",
					positions: [
						{ id: "g", name: "Guitar", cells: [cell(1, 0), cell(1, 1)] },
						{ id: "v", name: "Vocals", cells: [cell(3, 2), cell(3, 3)] },
					],
				},
				{
					name: "Kids",
					positions: [{ id: "k", name: "Nursery", cells: [cell(0, 0)] }],
				},
			],
			0,
		);
		expect(m.get("Worship")).toEqual({ needed: 4, filled: 2 });
		expect(m.has("Kids")).toBe(false);
	});
});
