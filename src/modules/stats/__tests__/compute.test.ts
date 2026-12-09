import { describe, expect, it } from "vitest";
import { computePeopleStats, type StatsPerson } from "../compute";

const today = new Date("2026-12-10T12:00:00Z");
const p = (over: Partial<StatsPerson> = {}): StatsPerson => ({
	birthdate: null,
	joinDate: null,
	createdAt: new Date("2025-01-01T00:00:00Z"),
	statusName: null,
	email: "a@b.c",
	phone: "1",
	addressLine1: "x",
	householdId: null,
	canSignIn: false,
	...over,
});
const opts = {
	today,
	statusOrder: ["Visitor", "Member", "Serve Team"],
	includeChildren: true,
};

describe("computePeopleStats", () => {
	it("counts statuses in order, with 'No status' last", () => {
		const s = computePeopleStats(
			[p({ statusName: "Member" }), p({ statusName: "Member" }), p()],
			opts,
		);
		expect(s.byStatus.map((b) => [b.label, b.count])).toEqual([
			["Visitor", 0],
			["Member", 2],
			["Serve Team", 0],
			["No status", 1],
		]);
	});

	it("buckets ages and hides child buckets when asked", () => {
		const people = [
			p({ birthdate: new Date("2020-01-01T00:00:00Z") }), // 6
			p({ birthdate: new Date("2008-12-10T00:00:00Z") }), // 18 today
			p({ birthdate: new Date("2007-12-10T00:00:00Z") }), // 19 today
			p({ birthdate: new Date("1950-06-01T00:00:00Z") }), // 76
			p(),
		];
		const s = computePeopleStats(people, opts);
		const get = (k: string) => s.byAge.find((b) => b.key === k)?.count;
		expect(get("6-12")).toBe(1);
		expect(get("13-18")).toBe(1);
		expect(get("19-29")).toBe(1);
		expect(get("65+")).toBe(1);
		expect(get("unknown")).toBe(1);
		const adults = computePeopleStats(people, {
			...opts,
			includeChildren: false,
		});
		expect(adults.byAge.map((b) => b.key)).toEqual([
			"19-29",
			"30-49",
			"50-64",
			"65+",
			"unknown",
		]);
	});

	it("new by month uses first-connected, falling back to created", () => {
		const s = computePeopleStats(
			[
				p({ joinDate: new Date("2026-12-01T00:00:00Z") }),
				p({ createdAt: new Date("2026-12-05T00:00:00Z") }),
				p({
					joinDate: new Date("2026-08-15T00:00:00Z"),
					createdAt: new Date("2026-12-05T00:00:00Z"),
				}),
				p({ joinDate: new Date("2026-01-01T00:00:00Z") }),
			],
			opts,
		);
		expect(s.newByMonth.map((m) => [m.label, m.count])).toEqual([
			["Jul", 0],
			["Aug", 1],
			["Sep", 0],
			["Oct", 0],
			["Nov", 0],
			["Dec", 2],
		]);
		expect(s.newThisMonth).toBe(2);
	});

	it("missing info, households and sign-ins", () => {
		const s = computePeopleStats(
			[
				p({ email: null, householdId: "h1", canSignIn: true }),
				p({ email: "", phone: null, addressLine1: null, householdId: "h1" }),
				p({
					householdId: "h2",
					statusName: "Visitor",
					birthdate: new Date("1990-01-01T00:00:00Z"),
				}),
			],
			opts,
		);
		expect(s.missing).toEqual({
			email: 2,
			phone: 1,
			address: 1,
			birthdate: 2,
			status: 2,
			household: 0,
		});
		expect(s.households).toBe(2);
		expect(s.canSignIn).toBe(1);
	});
});
