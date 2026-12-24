// Present is hidden from the leader app for now (docs/07 § 131).
import { describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { PRESENT_IN_LEADER_APP } from "@/lib/features";
import { allowedModules, leaderSections } from "../module-access";

const admin: AppUser = {
	id: "u",
	clerkId: null,
	role: "admin",
	firstName: "A",
	lastName: "B",
	email: "a@test.local",
	campusId: "campus-main",
	personId: "p",
};

describe("Present hidden from the leader app", () => {
	it("is off, so no section even for admins", () => {
		expect(PRESENT_IN_LEADER_APP).toBe(false);
		expect(allowedModules(admin).present).toBe(false);
		expect(leaderSections(admin)).not.toContain("present");
		expect(leaderSections(admin)).toContain("services");
	});
	it("keeps Present access itself (the Present site still works)", () => {
		expect(can(admin, "present.view")).toBe(true);
	});
});
