import { describe, expect, it } from "vitest";
import { accessSummary, isServicesLevel } from "../services-access-rules";

const base = {
	leads: [] as string[],
	onTeams: [] as string[],
	servicesGrant: null,
};

describe("accessSummary (docs/07 § 96)", () => {
	it("follows teams on Automatic", () => {
		expect(
			accessSummary({
				...base,
				role: "member",
				level: "auto",
				leads: ["Worship"],
				onTeams: ["Worship", "Greeters"],
			}),
		).toBe("Team leader of Worship; team member on Greeters.");
		expect(accessSummary({ ...base, role: "member", level: "auto" })).toMatch(
			/^No Services access yet/,
		);
		expect(accessSummary({ ...base, role: "staff", level: "auto" })).toBe(
			"All of Services (staff).",
		);
	});

	it("says when a hand-set level wins", () => {
		expect(
			accessSummary({
				...base,
				role: "member",
				level: "member",
				leads: ["Worship"],
			}),
		).toMatch(/leader rights for Worship are switched off/);
		expect(accessSummary({ ...base, role: "member", level: "full" })).toBe(
			"All of Services (set by hand).",
		);
		expect(accessSummary({ ...base, role: "admin", level: "none" })).toBe(
			"Everything (admin).",
		);
	});

	it("knows the levels", () => {
		expect(isServicesLevel("full")).toBe(true);
		expect(isServicesLevel("boss")).toBe(false);
	});
});
