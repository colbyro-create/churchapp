import { describe, expect, it } from "vitest";
import {
	type CoverageTeam,
	percentFilled,
	planCoverage,
	spotNote,
} from "../overview-rules";

const p = (
	status: "unconfirmed" | "confirmed" | "declined",
	name: string,
	visible = true,
) => ({ status, name, visible });

const teams: CoverageTeam[] = [
	{
		name: "Worship",
		positions: [
			{
				id: "bass",
				name: "Bass guitar",
				cells: [
					{ needed: 1, open: 1, people: [p("declined", "Mike")] },
					{ needed: 1, open: 0, people: [p("confirmed", "Mike")] },
				],
			},
			{
				id: "vox",
				name: "Vocals",
				cells: [
					{
						needed: 2,
						open: 0,
						people: [p("confirmed", "Sarah"), p("unconfirmed", "Jen")],
					},
					{ needed: 2, open: 2, people: [] },
				],
			},
		],
	},
	{
		name: "Hospitality",
		positions: [
			{
				id: "greet",
				name: "Greeter",
				cells: [
					{
						needed: 3,
						open: 2,
						people: [p("unconfirmed", "Ben"), p("declined", "Kid", false)],
					},
				],
			},
		],
	},
];

describe("planCoverage", () => {
	it("adds up needed, filled, waiting and open spots", () => {
		const c = planCoverage(teams, 0);
		expect(c).toMatchObject({
			needed: 6,
			open: 3,
			filled: 3,
			confirmed: 1,
			waiting: 2,
		});
		expect(c.spots).toEqual([
			{
				positionId: "bass",
				positionName: "Bass guitar",
				teamName: "Worship",
				open: 1,
				declined: ["Mike"],
			},
			{
				positionId: "greet",
				positionName: "Greeter",
				teamName: "Hospitality",
				open: 2,
				// A child who declined is never named.
				declined: [],
			},
		]);
	});

	it("skips positions that have no cell for that plan", () => {
		const c = planCoverage(teams, 1);
		expect(c).toMatchObject({ needed: 3, open: 2, filled: 1 });
		expect(c.spots.map((s) => s.positionId)).toEqual(["vox"]);
	});
});

describe("spotNote", () => {
	const spot = {
		positionId: "x",
		positionName: "X",
		teamName: "T",
		open: 1,
		declined: [] as string[],
	};
	it("says who declined, or that it's open", () => {
		expect(spotNote(spot)).toBe("Open");
		expect(spotNote({ ...spot, open: 3 })).toBe("3 open");
		expect(spotNote({ ...spot, declined: ["Mike"] })).toBe("Mike declined");
		expect(spotNote({ ...spot, declined: ["Mike", "Sam"] })).toBe(
			"Mike and Sam declined",
		);
		expect(spotNote({ ...spot, declined: ["Mike", "Sam", "Jo"] })).toBe(
			"Mike and 2 others declined",
		);
	});
});

describe("percentFilled", () => {
	it("rounds, caps at 100 and counts nothing-needed as full", () => {
		expect(percentFilled({ needed: 3, filled: 2 })).toBe(67);
		expect(percentFilled({ needed: 2, filled: 5 })).toBe(100);
		expect(percentFilled({ needed: 0, filled: 0 })).toBe(100);
	});
});
