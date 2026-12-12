import { describe, expect, it } from "vitest";
import {
	cleanCounts,
	isTime,
	mergeSessions,
	parseSessionKey,
	sessionKeyString,
} from "../sessions";

describe("session keys", () => {
	it("round-trips", () => {
		for (const raw of ["s_abc", "p_plan-1", "e_ev1", "d_2026-12-06_1000"]) {
			const k = parseSessionKey(raw);
			expect(k).not.toBeNull();
			expect(sessionKeyString(k as NonNullable<typeof k>)).toBe(raw);
		}
	});
	it("rejects junk", () => {
		for (const raw of [
			"x_1",
			"s_",
			"d_2026-02-30_1000",
			"d_2026-12-06_2500",
			"s_a/b",
			"p_../x",
		]) {
			expect(parseSessionKey(raw)).toBeNull();
		}
	});
	it("times", () => {
		expect(isTime("09:30")).toBe(true);
		expect(isTime("24:00")).toBe(false);
		expect(isTime("9:30")).toBe(false);
	});
});

describe("mergeSessions", () => {
	const d = (s: string) => new Date(s);
	it("a stored session replaces the plan it came from, newest first", () => {
		const rows = mergeSessions(
			[
				{
					startsAt: d("2026-12-06T16:00:00Z"),
					title: "Dec 6",
					servicePlanId: "p1",
					eventId: null,
				},
				{
					startsAt: d("2026-12-13T16:00:00Z"),
					title: "Dec 13",
					servicePlanId: "p2",
					eventId: null,
				},
			],
			[
				{
					id: "s1",
					startsAt: d("2026-12-06T16:00:00Z"),
					servicePlanId: "p1",
					eventId: null,
					note: "rain",
					total: 120,
					counted: 3,
				},
				{
					id: "s2",
					startsAt: d("2026-11-29T16:00:00Z"),
					servicePlanId: null,
					eventId: null,
					note: null,
					total: 0,
					counted: 0,
				},
			],
		);
		expect(rows.map((r) => r.key)).toEqual(["p_p2", "s_s1", "s_s2"]);
		expect(rows[1]).toMatchObject({ title: "Dec 6", total: 120, note: "rain" });
		expect(rows[2].total).toBeNull();
	});
	it("calendar dates too", () => {
		const rows = mergeSessions(
			[
				{
					startsAt: d("2026-12-09T01:00:00Z"),
					title: "Youth",
					servicePlanId: null,
					eventId: "e1",
				},
			],
			[],
		);
		expect(rows[0].key).toBe("e_e1");
	});
});

describe("cleanCounts", () => {
	const ok = new Set(["a", "b", "c"]);
	it("keeps numbers, blanks clear, unknown groups ignored", () => {
		expect(cleanCounts({ a: "12", b: " ", c: "0", z: "5" }, ok)).toEqual({
			counts: { a: 12, c: 0 },
			cleared: ["b"],
		});
	});
	it("rejects non-numbers and huge numbers", () => {
		expect(cleanCounts({ a: "-1" }, ok)).toHaveProperty("error");
		expect(cleanCounts({ a: "1.5" }, ok)).toHaveProperty("error");
		expect(cleanCounts({ a: "10001" }, ok)).toHaveProperty("error");
	});
});
