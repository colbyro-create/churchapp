import { describe, expect, it } from "vitest";
import { rulesFromForm, rulesToSearch } from "../form";
import {
	describeRules,
	EMPTY_RULES,
	listRulesSchema,
	rulesToWhere,
} from "../rules";

const today = new Date("2026-12-10T15:00:00Z");

describe("listRulesSchema", () => {
	it("fills defaults and rejects junk", () => {
		expect(listRulesSchema.parse({})).toEqual(EMPTY_RULES);
		expect(listRulesSchema.safeParse({ birthdayMonth: 13 }).success).toBe(
			false,
		);
		expect(listRulesSchema.safeParse({ ageGroup: "teens" }).success).toBe(
			false,
		);
	});
});

describe("rulesToWhere", () => {
	it("no rules → no conditions", () => {
		expect(rulesToWhere(EMPTY_RULES, today)).toEqual([]);
	});

	it("builds one condition per rule", () => {
		const where = rulesToWhere(
			{
				...EMPTY_RULES,
				tagsAll: ["t1", "t2"],
				tagsNone: ["t3"],
				statusIds: ["s1"],
				ageGroup: "adults",
				joinedWithinDays: 30,
				hasEmail: "yes",
				inHousehold: "no",
			},
			today,
		);
		expect(where).toEqual([
			{ tags: { some: { tagId: "t1" } } },
			{ tags: { some: { tagId: "t2" } } },
			{ tags: { none: { tagId: { in: ["t3"] } } } },
			{ membershipStatusId: { in: ["s1"] } },
			{
				OR: [
					{ birthdate: null },
					{ birthdate: { lte: new Date("2007-12-10T00:00:00Z") } },
				],
			},
			{ joinDate: { gte: new Date("2026-11-10T00:00:00Z") } },
			{ email: { not: null } },
			{ householdId: null },
		]);
	});

	it("children = born after the cutoff", () => {
		expect(
			rulesToWhere({ ...EMPTY_RULES, ageGroup: "children" }, today),
		).toEqual([{ birthdate: { gt: new Date("2007-12-10T00:00:00Z") } }]);
	});
});

describe("form round trip", () => {
	it("rules → query string → rules", () => {
		const rules = {
			...EMPTY_RULES,
			tagsAll: ["a", "b"],
			statusIds: ["s"],
			birthdayMonth: 4,
			hasEmail: "no" as const,
		};
		const back = listRulesSchema.parse(
			rulesFromForm(new URLSearchParams(rulesToSearch(rules, "x"))),
		);
		expect(back).toEqual(rules);
	});
});

describe("describeRules", () => {
	it("reads like English", () => {
		expect(
			describeRules(
				{
					...EMPTY_RULES,
					statusIds: ["v"],
					tagsAll: ["n"],
					birthdayMonth: 3,
				},
				{
					tags: new Map([["n", "New this month"]]),
					statuses: new Map([["v", "Visitor"]]),
				},
			),
		).toEqual([
			"Status: Visitor",
			"Tagged New this month",
			"Birthday in March",
		]);
		expect(
			describeRules(EMPTY_RULES, { tags: new Map(), statuses: new Map() }),
		).toEqual(["Everyone"]);
	});
});
