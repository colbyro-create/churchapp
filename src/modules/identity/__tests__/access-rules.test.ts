import { describe, expect, it } from "vitest";
import {
	AREAS,
	areaChoices,
	effectiveRole,
	grantsToStore,
	hasFullAccess,
	readInviteGrants,
} from "../access-rules";

describe("access rules (docs/07 § 137)", () => {
	it("admins and staff have full access; others don't", () => {
		expect(hasFullAccess("admin")).toBe(true);
		expect(hasFullAccess("staff")).toBe(true);
		for (const r of ["leader", "volunteer", "member", "planner"]) {
			expect(hasFullAccess(r)).toBe(false);
		}
	});

	it("a member given any area becomes a leader", () => {
		expect(effectiveRole("member", { groups: "view" })).toBe("leader");
		expect(effectiveRole("member", { groups: "none" })).toBe("member");
		expect(effectiveRole("volunteer", { groups: "edit" })).toBe("volunteer");
		expect(effectiveRole("staff", { groups: "edit" })).toBe("staff");
	});

	it("only leaders and volunteers store areas", () => {
		expect(grantsToStore("staff", { people: "manage" })).toEqual({});
		expect(grantsToStore("member", { people: "manage" })).toEqual({});
		expect(
			grantsToStore("leader", {
				people: "manage",
				calendar: "none",
				present: "manage",
				prayer: "edit",
			}),
		).toEqual({ people: "manage", present: "edit", prayer: "view" });
	});

	it("every area has No access first", () => {
		for (const a of AREAS) expect(areaChoices(a)[0]).toBe("none");
		expect(areaChoices("present")).toEqual(["none", "view", "edit"]);
		expect(areaChoices("prayer")).toEqual(["none", "view", "manage"]);
	});

	it("reads invite grants safely", () => {
		expect(readInviteGrants(null)).toEqual({});
		expect(readInviteGrants([1])).toEqual({});
		expect(
			readInviteGrants({ groups: "edit", people: "owner", hack: "manage" }),
		).toEqual({ groups: "edit" });
	});
});
