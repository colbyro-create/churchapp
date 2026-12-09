import { describe, expect, it } from "vitest";
import { decidePersonClaim } from "./person-claim";

const today = new Date(Date.UTC(2026, 11, 10));
const adult = (id: string, roles: string[] = []) => ({
	id,
	birthdate: new Date(Date.UTC(1980, 0, 1)),
	householdRoles: roles,
});

describe("decidePersonClaim", () => {
	it("links the single adult record", () => {
		expect(
			decidePersonClaim({ candidates: [adult("a")], hasName: false, today }),
		).toEqual({ kind: "link", personId: "a" });
	});

	it("links an adult with no birthdate on file", () => {
		expect(
			decidePersonClaim({
				candidates: [{ id: "a", birthdate: null, householdRoles: ["head"] }],
				hasName: false,
				today,
			}),
		).toEqual({ kind: "link", personId: "a" });
	});

	it("picks the parent when a child shares the email", () => {
		const child = {
			id: "kid",
			birthdate: new Date(Date.UTC(2015, 5, 1)),
			householdRoles: ["child"],
		};
		expect(
			decidePersonClaim({
				candidates: [child, adult("mom", ["head"])],
				hasName: false,
				today,
			}),
		).toEqual({ kind: "link", personId: "mom" });
	});

	it("never claims someone 18 or under", () => {
		const eighteen = {
			id: "teen",
			birthdate: new Date(Date.UTC(2008, 0, 1)),
			householdRoles: [],
		};
		expect(
			decidePersonClaim({ candidates: [eighteen], hasName: true, today }),
		).toEqual({ kind: "none", reason: "only_children" });
	});

	it("never claims someone listed as a child, even without a birthdate", () => {
		expect(
			decidePersonClaim({
				candidates: [{ id: "c", birthdate: null, householdRoles: ["child"] }],
				hasName: true,
				today,
			}),
		).toEqual({ kind: "none", reason: "only_children" });
	});

	it("leaves a shared couple email unlinked", () => {
		expect(
			decidePersonClaim({
				candidates: [adult("a", ["head"]), adult("b", ["spouse"])],
				hasName: true,
				today,
			}),
		).toEqual({ kind: "none", reason: "ambiguous" });
	});

	it("creates a record only when the name is known", () => {
		expect(decidePersonClaim({ candidates: [], hasName: true, today })).toEqual(
			{ kind: "create" },
		);
		expect(
			decidePersonClaim({ candidates: [], hasName: false, today }),
		).toEqual({ kind: "none", reason: "no_name" });
	});
});
