import { describe, expect, it } from "vitest";
import { weekCards } from "../lead-weeks";

const plan = {
	id: "p1",
	title: "Sunday",
	when: "Sun, Dec 20",
	short: "Dec 20",
};

describe("weekCards", () => {
	it("counts filled and open spots across positions", () => {
		const [w] = weekCards({
			plans: [plan],
			positions: [
				{ id: "a", name: "Vocals" },
				{ id: "b", name: "Keys" },
			],
			cells: {
				"p1:a": {
					needed: 2,
					open: 1,
					people: [
						{ name: "Sarah", status: "confirmed" },
						{ name: "Pat", status: "declined" },
					],
				},
				"p1:b": {
					needed: 1,
					open: 0,
					people: [{ name: "Lena", status: "unconfirmed" }],
				},
			},
		});
		expect(w).toMatchObject({ total: 3, filled: 2, open: 1, percent: 67 });
		expect(w.rows).toEqual([
			{
				position: "Vocals",
				positionId: "a",
				needed: 2,
				names: ["Sarah"],
				open: 1,
			},
			{
				position: "Keys",
				positionId: "b",
				needed: 1,
				names: ["Lena"],
				open: 0,
			},
		]);
	});

	it("is full when nothing is needed", () => {
		const [w] = weekCards({ plans: [plan], positions: [], cells: {} });
		expect(w).toMatchObject({ total: 0, open: 0, percent: 100 });
	});
});
