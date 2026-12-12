import { describe, expect, it } from "vitest";
import {
	checkPicks,
	type FillInput,
	type FillPerson,
	frequencyLabel,
	planFill,
} from "../fill";
import {
	matrixQuery,
	monthTitle,
	parseMatrixParams,
	shiftMonth,
} from "../matrix-params";
import { scheduleWarnings } from "../rules";

const person = (id: string, over: Partial<FillPerson> = {}): FillPerson => ({
	id,
	name: id,
	isMinor: false,
	maxPerMonth: null,
	blockouts: [],
	...over,
});

const input = (over: Partial<FillInput> = {}): FillInput => ({
	plans: [
		{
			id: "p1",
			dayKey: "2026-12-06",
			positions: [{ id: "voc", open: 2, personIds: [] }],
		},
		{
			id: "p2",
			dayKey: "2026-12-13",
			positions: [{ id: "voc", open: 2, personIds: [] }],
		},
	],
	roster: new Map([["voc", ["ann", "bob", "cal"]]]),
	people: new Map(["ann", "bob", "cal"].map((id) => [id, person(id)])),
	busyDays: new Map(),
	monthCounts: new Map(),
	load: new Map(),
	...over,
});

describe("planFill", () => {
	it("spreads spots across the team", () => {
		const picks = planFill(input());
		expect(picks.map((p) => `${p.planId}:${p.personId}`)).toEqual([
			"p1:ann",
			"p1:bob",
			"p2:cal",
			"p2:ann",
		]);
	});

	it("skips children, blockouts, busy days and monthly limits", () => {
		const picks = planFill(
			input({
				people: new Map([
					["ann", person("ann", { isMinor: true })],
					[
						"bob",
						person("bob", {
							blockouts: [{ startsOn: "2026-12-01", endsOn: "2026-12-07" }],
						}),
					],
					["cal", person("cal", { maxPerMonth: 1 })],
				]),
				busyDays: new Map([["cal", new Set(["2026-12-13"])]]),
			}),
		);
		// p1: only cal is free. p2: bob free; cal is busy that day (and at limit).
		expect(picks.map((p) => `${p.planId}:${p.personId}`)).toEqual([
			"p1:cal",
			"p2:bob",
		]);
	});

	it("counts spots already held this month", () => {
		const picks = planFill(
			input({
				roster: new Map([["voc", ["ann"]]]),
				people: new Map([["ann", person("ann", { maxPerMonth: 2 })]]),
				monthCounts: new Map([["ann|2026-12", 1]]),
			}),
		);
		expect(picks).toHaveLength(1);
	});

	it("never picks someone already at that spot (even if they declined)", () => {
		const base = input();
		const picks = planFill({
			...base,
			plans: [
				{
					id: "p1",
					dayKey: "2026-12-06",
					positions: [{ id: "voc", open: 1, personIds: ["ann"] }],
				},
			],
		});
		expect(picks.map((p) => p.personId)).toEqual(["bob"]);
	});

	it("puts whoever served least first", () => {
		const picks = planFill(
			input({
				load: new Map([
					["ann", 3],
					["bob", 1],
				]),
			}),
		);
		expect(picks[0]?.personId).toBe("cal");
	});
});

describe("checkPicks", () => {
	it("keeps allowed picks and drops the rest", () => {
		const ok = checkPicks(input(), [
			{ planId: "p1", positionId: "voc", personId: "ann" },
			{ planId: "p1", positionId: "voc", personId: "ann" }, // twice
			{ planId: "p1", positionId: "voc", personId: "zed" }, // not on roster
			{ planId: "p1", positionId: "voc", personId: "bob" },
			{ planId: "p1", positionId: "voc", personId: "cal" }, // only 2 open
			{ planId: "nope", positionId: "voc", personId: "cal" },
		]);
		expect(ok.map((p) => p.personId)).toEqual(["ann", "bob"]);
	});
});

describe("frequency", () => {
	it("labels", () => {
		expect(frequencyLabel(null)).toBe("As often as needed");
		expect(frequencyLabel(1)).toBe("Once a month");
		expect(frequencyLabel(3)).toBe("Up to 3 times a month");
	});

	it("warns past the monthly limit", () => {
		const f = {
			blockedOut: false,
			sameDay: [],
			recentCount: 4,
			declinedHere: false,
		};
		expect(scheduleWarnings({ ...f, maxPerMonth: 2, monthCount: 2 })).toEqual([
			"asked for 2× a month (has 2)",
		]);
		expect(scheduleWarnings({ ...f, maxPerMonth: 2, monthCount: 1 })).toEqual([
			"served 4× in 4 weeks",
		]);
	});
});

describe("matrix params", () => {
	it("parses and rebuilds", () => {
		const p = parseMatrixParams(
			{
				type: "service-type-sunday",
				month: "2027-01",
				plan: ["a", "a", "b c"],
			},
			"2026-12-11",
		);
		expect(p).toEqual({
			typeId: "service-type-sunday",
			month: "2027-01",
			planIds: ["a"],
			count: null,
		});
		expect(matrixQuery(p)).toBe(
			"type=service-type-sunday&month=2027-01&plan=a",
		);
		expect(parseMatrixParams({ month: "2026-13" }, "2026-12-11").month).toBe(
			"2026-12",
		);
	});

	it("defaults to previous 1 / next 4 plans, clamped", () => {
		expect(parseMatrixParams({}, "2026-12-11").count).toEqual({
			prev: 1,
			next: 4,
		});
		const p = parseMatrixParams({ prev: "20", next: "0" }, "2026-12-11");
		expect(p.count).toEqual({ prev: 8, next: 1 });
		expect(matrixQuery({ ...p, typeId: "t" })).toBe("type=t&prev=8&next=1");
		expect(parseMatrixParams({ month: "2027-02" }, "2026-12-11").count).toBe(
			null,
		);
	});

	it("moves months", () => {
		expect(shiftMonth("2026-12", 1)).toBe("2027-01");
		expect(shiftMonth("2026-01", -1)).toBe("2025-12");
		expect(monthTitle("2026-12")).toBe("December 2026");
	});
});
