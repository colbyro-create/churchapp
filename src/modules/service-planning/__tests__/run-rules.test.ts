import { describe, expect, it } from "vitest";
import { currentItemIndex, groupByTeam, untilText } from "../run-rules";

const at = (min: number) => new Date(Date.UTC(2026, 11, 20, 16, min));

describe("currentItemIndex", () => {
	const items = [
		{ itemType: "header", durationSeconds: null },
		{ itemType: "song", durationSeconds: 300 },
		{ itemType: "song", durationSeconds: 240 },
		{ itemType: "item", durationSeconds: 1800 },
	];
	const starts = [at(0), at(0), at(5), at(9)];
	it("is -1 before the service", () => {
		expect(currentItemIndex(items, starts, at(-1))).toBe(-1);
	});
	it("finds the item on now, skipping headers", () => {
		expect(currentItemIndex(items, starts, at(0))).toBe(1);
		expect(currentItemIndex(items, starts, at(6))).toBe(2);
		expect(currentItemIndex(items, starts, at(20))).toBe(3);
	});
	it("is past the end once the last item is over", () => {
		expect(currentItemIndex(items, starts, at(40))).toBe(4);
	});
	it("is -1 with no timed items", () => {
		expect(currentItemIndex([], [], at(0))).toBe(-1);
	});
});

describe("groupByTeam", () => {
	it("groups by team with ones to chase first", () => {
		const teams = groupByTeam([
			{ team: "Worship", status: "confirmed" as const, name: "Ann" },
			{ team: "Ushers", status: "confirmed" as const, name: "Bo" },
			{ team: "Worship", status: "declined" as const, name: "Cy" },
			{ team: "Worship", status: "unconfirmed" as const, name: "Di" },
		]);
		expect(teams.map((t) => t.name)).toEqual(["Ushers", "Worship"]);
		expect(teams[1]?.people.map((p) => p.name)).toEqual(["Cy", "Di", "Ann"]);
		expect(teams[1]).toMatchObject({ confirmed: 1, waiting: 1, declined: 1 });
	});
});

describe("untilText", () => {
	it("words the time to the service", () => {
		expect(untilText(at(90), at(0))).toBe("in 1 hr 30 min");
		expect(untilText(at(12), at(0))).toBe("in 12 min");
		expect(untilText(at(0), at(0))).toBe("starting now");
		expect(untilText(at(0), at(20))).toBe("started 20 min ago");
	});
});
