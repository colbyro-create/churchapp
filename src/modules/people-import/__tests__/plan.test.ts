import { describe, expect, it } from "vitest";
import { matchStatus, planImport, type Snapshot } from "../plan";
import type { ImportRecord } from "../records";

const today = new Date("2026-12-10T12:00:00Z");
const statuses = [
	{ id: "s-visitor", name: "Visitor" },
	{ id: "s-member", name: "Member" },
	{ id: "s-serve", name: "Serve Team" },
];
const empty: Snapshot = { people: [], households: [], statuses };

function rec(over: Partial<ImportRecord>): ImportRecord {
	return {
		row: 2,
		pcoId: null,
		firstName: "A",
		nickname: null,
		middleName: null,
		lastName: "B",
		email: null,
		phone: null,
		birthdate: null,
		anniversary: null,
		gender: null,
		maritalStatus: null,
		membership: null,
		inactive: false,
		child: false,
		addressLine1: null,
		addressLine2: null,
		city: null,
		state: null,
		postalCode: null,
		householdKey: null,
		householdName: null,
		householdPrimary: false,
		...over,
	};
}

describe("matchStatus", () => {
	it("matches names and common Planning Center words", () => {
		expect(matchStatus("member", statuses)).toBe("s-member");
		expect(matchStatus("Guest", statuses)).toBe("s-visitor");
		expect(matchStatus("Volunteer", statuses)).toBe("s-serve");
		expect(matchStatus("Regular Attender Plus", statuses)).toBeNull();
	});
});

describe("planImport", () => {
	it("creates new people and keeps a family together in one new household", () => {
		const { plans, summary } = planImport(
			[
				rec({
					row: 2,
					firstName: "Mike",
					lastName: "T",
					householdKey: "h1",
					householdName: "Thompson",
					householdPrimary: true,
				}),
				rec({ row: 3, firstName: "Sarah", lastName: "T", householdKey: "h1" }),
				rec({
					row: 4,
					firstName: "Ellie",
					lastName: "T",
					householdKey: "h1",
					birthdate: "2015-03-01",
				}),
			],
			empty,
			{ today },
		);
		expect(summary).toMatchObject({ create: 3, update: 0, newHouseholds: 1 });
		expect(
			plans.map((p) =>
				p.kind !== "skip" && p.household.kind === "new"
					? p.household.role
					: null,
			),
		).toEqual(["head", "adult", "child"]);
	});

	it("matches by Planning Center ID, then by email + name (goes-by counts)", () => {
		const snapshot: Snapshot = {
			...empty,
			people: [
				{
					id: "p1",
					pcoId: "100",
					email: null,
					firstName: "X",
					nickname: null,
					lastName: "Y",
					householdId: null,
				},
				{
					id: "p2",
					pcoId: null,
					email: "bob@x.com",
					firstName: "Robert",
					nickname: "Bob",
					lastName: "Smith",
					householdId: "hh",
				},
			],
		};
		const { plans, summary } = planImport(
			[
				rec({ pcoId: "100", firstName: "Changed", lastName: "Name" }),
				rec({
					pcoId: "200",
					firstName: "Bob",
					lastName: "smith",
					email: "bob@x.com",
					householdKey: "h2",
				}),
				rec({ firstName: "Bob", lastName: "Smith", email: "other@x.com" }),
			],
			snapshot,
			{ today },
		);
		expect(
			plans.map((p) =>
				p.kind === "skip" ? "skip" : `${p.kind}:${p.personId}`,
			),
		).toEqual(["update:p1", "update:p2", "create:null"]);
		// Already in a household → left there.
		expect(plans[1]?.kind !== "skip" && plans[1]?.household).toEqual({
			kind: "keep",
		});
		expect(summary).toMatchObject({ create: 1, update: 2 });
	});

	it("reuses households created by an earlier import", () => {
		const { plans } = planImport(
			[rec({ householdKey: "h1" })],
			{ ...empty, households: [{ id: "hh1", pcoId: "h1" }] },
			{ today },
		);
		expect(plans[0]?.kind !== "skip" && plans[0]?.household).toMatchObject({
			kind: "existing",
			householdId: "hh1",
			role: "adult",
		});
	});

	it("skips inactive people (unless asked) and duplicates in the file", () => {
		const records = [
			rec({ row: 2, pcoId: "1", inactive: true }),
			rec({ row: 3, pcoId: "2" }),
			rec({ row: 4, pcoId: "2" }),
			rec({ row: 5, email: "a@b.c" }),
			rec({ row: 6, email: "a@b.c" }),
		];
		const first = planImport(records, empty, { today });
		expect(first.plans.map((p) => p.kind)).toEqual([
			"skip",
			"create",
			"skip",
			"create",
			"skip",
		]);
		const all = planImport(records, empty, { today, skipInactive: false });
		expect(all.plans[0]?.kind).toBe("create");
	});

	it("counts membership values it doesn't recognise", () => {
		const { plans, summary } = planImport(
			[
				rec({ membership: "Member" }),
				rec({ membership: "Partner" }),
				rec({ membership: "Partner" }),
			],
			empty,
			{ today },
		);
		expect(plans[0]?.kind !== "skip" && plans[0]?.statusId).toBe("s-member");
		expect(summary.unknownMemberships).toEqual({ Partner: 2 });
	});
});
