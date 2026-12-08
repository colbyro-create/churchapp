import { describe, expect, it } from "vitest";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { minorBirthdateCutoff } from "../minors";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("minorBirthdateCutoff", () => {
	const today = d("2026-12-08");
	const cutoff = minorBirthdateCutoff(today);

	it("is 19 years before today", () => {
		expect(cutoff.toISOString().slice(0, 10)).toBe("2007-12-08");
	});

	it("agrees with isProtectedMinor around the boundary", () => {
		for (const b of ["2007-12-07", "2007-12-08", "2007-12-09", "2008-06-01"]) {
			const bd = d(b);
			expect(bd > cutoff).toBe(isProtectedMinor(bd, today));
		}
	});
});
